import React, { useState, useEffect, useRef } from 'react';
import Tesseract from 'tesseract.js';
import {
  Zap, Plus, Camera, Trash2, Settings, Crown, Clock,
  Sun, Moon, Check, X, ShieldCheck, FileText, AlertTriangle, Crop
} from 'lucide-react';

interface Appliance {
  id: string;
  name: string;
  wattage: number;
  hours: number;
  minutes: number;
}

const DEFAULT_APPLIANCES: Appliance[] = [
  { id: '1', name: '2kW Fan Heater', wattage: 2000, hours: 2, minutes: 30 },
  { id: '2', name: 'Dehumidifier', wattage: 280, hours: 6, minutes: 0 },
];

export default function App() {
  // Persistent State (100% Local Storage)
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('wb_dark') === 'true');
  const [currency, setCurrency] = useState<'GBP' | 'EUR'>(() => (localStorage.getItem('wb_curr') as 'GBP' | 'EUR') || 'GBP');
  const [unitRate, setUnitRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_rate') || '28.50'));
  const [offPeakRate, setOffPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_offpeak') || '8.50'));
  const [useOffPeak, setUseOffPeak] = useState<boolean>(false);
  const [weeklyBudget, setWeeklyBudget] = useState<number>(() => parseFloat(localStorage.getItem('wb_budget') || '25.00'));
  const [isPremium, setIsPremium] = useState<boolean>(() => localStorage.getItem('wb_pro') === 'true');
  const [appliances, setAppliances] = useState<Appliance[]>(() => {
    const saved = localStorage.getItem('wb_appliances');
    return saved ? JSON.parse(saved) : DEFAULT_APPLIANCES;
  });

  // UI & Modal States
  const [selectedId, setSelectedId] = useState<string>(appliances[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'calc' | 'settings'>('calc');
  const [showPaywall, setShowPaywall] = useState<boolean>(false);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showTariffModal, setShowTariffModal] = useState<boolean>(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  // Add Appliance Form
  const [newName, setNewName] = useState('');
  const [newWattage, setNewWattage] = useState('');

  // Tariff Edit Form
  const [tempRate, setTempRate] = useState(unitRate.toString());

  // On-Device OCR & Cropper State
  const [ocrTarget, setOcrTarget] = useState<'tariff' | 'wattage' | null>(null);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState({ x: 15, y: 30, w: 70, h: 35 }); // Percentages
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  // Sync to localStorage
  useEffect(() => { localStorage.setItem('wb_dark', String(darkMode)); }, [darkMode]);
  useEffect(() => { localStorage.setItem('wb_curr', currency); }, [currency]);
  useEffect(() => { localStorage.setItem('wb_rate', String(unitRate)); }, [unitRate]);
  useEffect(() => { localStorage.setItem('wb_offpeak', String(offPeakRate)); }, [offPeakRate]);
  useEffect(() => { localStorage.setItem('wb_budget', String(weeklyBudget)); }, [weeklyBudget]);
  useEffect(() => { localStorage.setItem('wb_pro', String(isPremium)); }, [isPremium]);
  useEffect(() => { localStorage.setItem('wb_appliances', JSON.stringify(appliances)); }, [appliances]);

  const sym = currency === 'GBP' ? '£' : '€';
  const subUnit = currency === 'GBP' ? 'p/kWh' : 'c/kWh';
  const activeRate = useOffPeak ? offPeakRate : unitRate;
  const selectedApp = appliances.find(a => a.id === selectedId) || appliances[0];

  // Cost Calculations
  const calcHourlyCost = (watts: number) => (watts / 1000) * (activeRate / 100);
  const calcSessionCost = (app: Appliance) => {
    const totalHours = (app.hours || 0) + (app.minutes || 0) / 60;
    return calcHourlyCost(app.wattage) * totalHours;
  };

  const updateApplianceTime = (id: string, field: 'hours' | 'minutes', val: string) => {
    const num = Math.max(0, Math.min(field === 'hours' ? 24 : 59, parseInt(val || '0', 10) || 0));
    setAppliances(prev => prev.map(a => (a.id === id ? { ...a, [field]: num } : a)));
  };

  const handleOpenAddModal = () => {
    if (!isPremium && appliances.length >= 3) {
      setShowPaywall(true);
      return;
    }
    setNewName('');
    setNewWattage('');
    setShowAddModal(true);
  };

  const handleSaveAppliance = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(newWattage);
    if (!newName.trim() || isNaN(w) || w <= 0) return;
    const created: Appliance = {
      id: Date.now().toString(),
      name: newName.trim(),
      wattage: w,
      hours: 1,
      minutes: 0,
    };
    setAppliances(prev => [...prev, created]);
    setSelectedId(created.id);
    setShowAddModal(false);
  };

  const handleDeleteAppliance = (id: string) => {
    const updated = appliances.filter(a => a.id !== id);
    setAppliances(updated);
    if (selectedId === id && updated.length > 0) setSelectedId(updated[0].id);
  };

  // Trigger Camera / File Picker (PRO Gated)
  const triggerOcrScan = (target: 'tariff' | 'wattage') => {
    if (!isPremium) {
      setShowPaywall(true);
      return;
    }
    setOcrTarget(target);
    setOcrError(null);
    fileInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawImageSrc(reader.result as string);
      setCropBox({ x: 15, y: 30, w: 70, h: 35 });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Crop image in memory & run 100% On-Device Tesseract OCR
  const runCroppedOcr = async () => {
    if (!imgRef.current || !rawImageSrc || !ocrTarget) return;
    setIsScanning(true);
    setScanProgress(10);
    setOcrError(null);

    try {
      const img = imgRef.current;
      const canvas = document.createElement('canvas');
      const sx = (cropBox.x / 100) * img.naturalWidth;
      const sy = (cropBox.y / 100) * img.naturalHeight;
      const sw = (cropBox.w / 100) * img.naturalWidth;
      const sh = (cropBox.h / 100) * img.naturalHeight;

      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const croppedDataUrl = canvas.toDataURL('image/png');

      const result = await Tesseract.recognize(croppedDataUrl, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            setScanProgress(Math.round(m.progress * 100));
          }
        },
      });

      const text = result.data.text;

      if (ocrTarget === 'tariff') {
        // Match numbers like 28.50p, 24.12 p/kWh, or standalone decimal rates
        const rateMatch =
          text.match(/(\d{1,2}\.\d{1,4})\s*(?:p|pence|c|cents|\/kwh)/i) ||
          text.match(/(\d{1,2}\.\d{1,4})/);
        if (rateMatch) {
          const extracted = parseFloat(rateMatch[1]);
          setTempRate(extracted.toString());
          setRawImageSrc(null); // Discard image immediately
        } else {
          setOcrError('Could not detect a rate. Try tightening the crop box around the number.');
        }
      } else if (ocrTarget === 'wattage') {
        // Match kW (e.g. 2.0kW -> 2000W) or Watts (e.g. 2000W)
        const kwMatch = text.match(/(\d+(?:\.\d+)?)\s*kw/i);
        const wMatch = text.match(/(\d{2,4})\s*w(?:att)?s?\b/i) || text.match(/\b(\d{2,4})\b/);
        if (kwMatch) {
          setNewWattage(Math.round(parseFloat(kwMatch[1]) * 1000).toString());
          setRawImageSrc(null);
        } else if (wMatch) {
          setNewWattage(wMatch[1]);
          setRawImageSrc(null);
        } else {
          setOcrError('Could not detect wattage. Crop tightly around the W or kW figure.');
        }
      }
    } catch {
      setOcrError('Local scan failed. Please enter the number manually.');
    } finally {
      setIsScanning(false);
    }
  };

  // Payment Placeholder
  const handlePurchasePremium = () => {
    // Wire this function to Stripe Checkout or RevenueCat / Play Billing when wrapping
    setIsPremium(true);
    setShowPaywall(false);
    alert('Premium Unlocked! Unlimited appliances and on-device camera scanning are now active.');
  };

  const handleWipeAllData = () => {
    if (window.confirm('Delete all saved appliances, tariffs, and settings from this device?')) {
      localStorage.clear();
      setAppliances(DEFAULT_APPLIANCES);
      setUnitRate(28.5);
      setOffPeakRate(8.5);
      setWeeklyBudget(25);
      setIsPremium(false);
      alert('All local data erased.');
    }
  };

  const themeBg = darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900';
  const cardBg = darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm';
  const inputBg = darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-100 border-slate-300 text-slate-900';

  return (
    <div className={`min-h-screen pb-24 transition-colors ${themeBg}`}>
      {/* Hidden File Input for Camera / Screenshot Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Top Header */}
      <header className={`sticky top-0 z-20 border-b px-4 py-3 backdrop-blur-md ${darkMode ? 'bg-slate-950/90 border-slate-800' : 'bg-white/90 border-slate-200'}`}>
        <div className="mx-auto flex max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">WattBudget</h1>
              <p className="text-xs text-slate-400">100% On-Device Energy Tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isPremium ? (
              <button
                onClick={() => setShowPaywall(true)}
                className="flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-500 border border-amber-500/30"
              >
                <Crown className="h-3.5 w-3.5" /> Go Pro
              </button>
            ) : (
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
                <Crown className="h-3.5 w-3.5" /> PRO
              </span>
            )}
            <button
              onClick={() => setDarkMode(!darkMode)}
              className={`rounded-xl p-2 border ${cardBg}`}
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-4 p-4">
        {activeTab === 'calc' ? (
          <>
            {/* Tariff Card */}
            <section className={`rounded-2xl border p-4 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Active Electricity Rate
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-emerald-500">
                      {activeRate.toFixed(2)}
                    </span>
                    <span className="text-sm font-medium text-slate-400">{subUnit}</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setTempRate(unitRate.toString());
                    setShowTariffModal(true);
                  }}
                  className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  Edit / Scan Rate
                </button>
              </div>

              {/* Peak / Off-Peak Selector */}
              <div className="mt-3 flex items-center justify-between border-t border-slate-500/15 pt-3 text-xs">
                <span className="text-slate-400">Tariff Mode:</span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setUseOffPeak(false)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${!useOffPeak ? 'bg-emerald-500 text-white' : 'bg-slate-500/10 text-slate-400'}`}
                  >
                    Standard ({unitRate}p)
                  </button>
                  <button
                    onClick={() => (isPremium ? setUseOffPeak(true) : setShowPaywall(true))}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${useOffPeak ? 'bg-emerald-500 text-white' : 'bg-slate-500/10 text-slate-400'}`}
                  >
                    Off-Peak ({offPeakRate}p) {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
                  </button>
                </div>
              </div>
            </section>

            {/* Saved Appliances Selector */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-400">
                  Your Devices ({appliances.length}{!isPremium ? '/3 Free' : ''})
                </h2>
                <button
                  onClick={handleOpenAddModal}
                  className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Device
                </button>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {appliances.map(app => {
                  const active = selectedApp?.id === app.id;
                  return (
                    <button
                      key={app.id}
                      onClick={() => setSelectedId(app.id)}
                      className={`shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : cardBg
                      }`}
                    >
                      <div className="text-sm font-bold">{app.name}</div>
                      <div className="text-xs text-slate-400">
                        {app.wattage}W • {sym}{calcHourlyCost(app.wattage).toFixed(2)}/hr
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Active Appliance Calculator & Manual Time Entry */}
            {selectedApp && (
              <section className={`rounded-2xl border p-5 space-y-5 ${cardBg}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-bold">{selectedApp.name}</h3>
                    <p className="text-xs text-slate-400">
                      Power Rating: <strong className="text-slate-200 dark:text-white">{selectedApp.wattage}W</strong> ({(selectedApp.wattage / 1000).toFixed(2)} kW)
                    </p>
                  </div>
                  {appliances.length > 1 && (
                    <button
                      onClick={() => handleDeleteAppliance(selectedApp.id)}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                      title="Delete device"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Hourly Rate Highlight */}
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3.5 flex items-center justify-between">
                  <span className="text-sm font-medium">Running Cost Per Hour</span>
                  <span className="text-2xl font-extrabold text-emerald-500">
                    {sym}{calcHourlyCost(selectedApp.wattage).toFixed(2)}<span className="text-xs font-normal">/hr</span>
                  </span>
                </div>

                {/* Manual Time Input (Hours & Minutes) */}
                <div>
                  <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Clock className="h-3.5 w-3.5" /> Enter Daily Run Time Manually
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={24}
                          value={selectedApp.hours}
                          onChange={e => updateApplianceTime(selectedApp.id, 'hours', e.target.value)}
                          className={`w-full rounded-xl border px-3.5 py-3 text-lg font-bold focus:border-emerald-500 focus:outline-none ${inputBg}`}
                        />
                        <span className="absolute right-3.5 top-3.5 text-xs font-semibold text-slate-400">
                          Hours
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={selectedApp.minutes}
                          onChange={e => updateApplianceTime(selectedApp.id, 'minutes', e.target.value)}
                          className={`w-full rounded-xl border px-3.5 py-3 text-lg font-bold focus:border-emerald-500 focus:outline-none ${inputBg}`}
                        />
                        <span className="absolute right-3.5 top-3.5 text-xs font-semibold text-slate-400">
                          Mins
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cost Projections Grid */}
                {(() => {
                  const session = calcSessionCost(selectedApp);
                  const weekly = session * 7;
                  const monthly = session * 30;
                  const budgetPct = Math.min(100, Math.round((weekly / Math.max(1, weeklyBudget)) * 100));

                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-3 gap-2.5 text-center">
                        <div className={`rounded-xl border p-3 ${inputBg}`}>
                          <div className="text-[11px] text-slate-400">Session / Day</div>
                          <div className="mt-1 text-base font-extrabold">{sym}{session.toFixed(2)}</div>
                        </div>
                        <div className={`rounded-xl border p-3 ${inputBg}`}>
                          <div className="text-[11px] text-slate-400">7 Days</div>
                          <div className="mt-1 text-base font-extrabold">{sym}{weekly.toFixed(2)}</div>
                        </div>
                        <div className={`rounded-xl border p-3 ${inputBg}`}>
                          <div className="text-[11px] text-slate-400">30 Days</div>
                          <div className="mt-1 text-base font-extrabold">{sym}{monthly.toFixed(2)}</div>
                        </div>
                      </div>

                      {/* Weekly Budget Bar */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-400">Weekly Budget Impact ({sym}{weeklyBudget.toFixed(2)} cap)</span>
                          <span className={`font-bold ${budgetPct > 80 ? 'text-rose-500' : 'text-emerald-500'}`}>
                            {budgetPct}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-500/20">
                          <div
                            className={`h-full transition-all ${budgetPct > 80 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: `${budgetPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </section>
            )}
          </>
        ) : (
          /* Settings & Legal Tab */
          <section className="space-y-4">
            <div className={`rounded-2xl border p-4 space-y-4 ${cardBg}`}>
              <h2 className="text-base font-bold">Preferences & Budget</h2>

              <div className="flex items-center justify-between">
                <span className="text-sm">Currency</span>
                <div className="flex gap-2">
                  {(['GBP', 'EUR'] as const).map(c => (
                    <button
                      key={c}
                      onClick={() => setCurrency(c)}
                      className={`rounded-lg px-3 py-1 text-xs font-bold ${currency === c ? 'bg-emerald-500 text-white' : inputBg}`}
                    >
                      {c === 'GBP' ? '£ GBP' : '€ EUR'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400">Weekly Energy Budget Target ({sym})</label>
                <input
                  type="number"
                  step="1"
                  value={weeklyBudget}
                  onChange={e => setWeeklyBudget(parseFloat(e.target.value) || 0)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm font-bold ${inputBg}`}
                />
              </div>

              {isPremium && (
                <div>
                  <label className="text-xs text-slate-400">Off-Peak Night Tariff ({subUnit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={offPeakRate}
                    onChange={e => setOffPeakRate(parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm font-bold ${inputBg}`}
                  />
                </div>
              )}
            </div>

            {/* Developer Demo Switch to Test Free vs Pro */}
            <div className={`rounded-2xl border p-4 flex items-center justify-between ${cardBg}`}>
              <div>
                <div className="text-sm font-bold">Developer Demo: Pro Mode</div>
                <div className="text-xs text-slate-400">Toggle Free vs. Premium (£2.49) limits</div>
              </div>
              <button
                onClick={() => setIsPremium(!isPremium)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${isPremium ? 'bg-emerald-500 text-white' : 'bg-slate-600 text-white'}`}
              >
                {isPremium ? 'PRO Active' : 'Free Active'}
              </button>
            </div>

            {/* Privacy & Legal Compliance */}
            <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
              <h2 className="text-base font-bold">Privacy & Legal (UK & EU GDPR)</h2>
              <button
                onClick={() => setLegalDoc('privacy')}
                className="flex w-full items-center justify-between rounded-xl border border-slate-500/20 p-3 text-left text-sm"
              >
                <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Privacy Policy (On-Device OCR)</span>
                <span className="text-xs text-slate-400">Read</span>
              </button>
              <button
                onClick={() => setLegalDoc('terms')}
                className="flex w-full items-center justify-between rounded-xl border border-slate-500/20 p-3 text-left text-sm"
              >
                <span className="flex items-center gap-2"><FileText className="h-4 w-4 text-emerald-500" /> Terms & Cost Estimate Waiver</span>
                <span className="text-xs text-slate-400">Read</span>
              </button>
              <button
                onClick={handleWipeAllData}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs font-bold text-rose-500"
              >
                <Trash2 className="h-4 w-4" /> Delete All Local Data
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className={`fixed bottom-0 left-0 right-0 border-t px-6 py-2.5 ${darkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="mx-auto flex max-w-md justify-around">
          <button
            onClick={() => setActiveTab('calc')}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${activeTab === 'calc' ? 'text-emerald-500' : 'text-slate-400'}`}
          >
            <Zap className="h-5 w-5" /> Calculator
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${activeTab === 'settings' ? 'text-emerald-500' : 'text-slate-400'}`}
          >
            <Settings className="h-5 w-5" /> Settings & Legal
          </button>
        </div>
      </nav>

      {/* MODAL: Edit Tariff */}
      {showTariffModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Set Electricity Tariff</h3>
              <button onClick={() => setShowTariffModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <button
              onClick={() => triggerOcrScan('tariff')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-3 text-xs font-bold text-emerald-500"
            >
              <Camera className="h-4 w-4" /> Scan Bill Screenshot
              {!isPremium && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] text-black">PRO</span>}
            </button>

            <div>
              <label className="text-xs text-slate-400">Unit Rate ({subUnit})</label>
              <input
                type="number"
                step="0.01"
                value={tempRate}
                onChange={e => setTempRate(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3.5 py-2.5 text-base font-bold ${inputBg}`}
              />
            </div>

            <button
              onClick={() => {
                const parsed = parseFloat(tempRate);
                if (!isNaN(parsed) && parsed > 0) setUnitRate(parsed);
                setShowTariffModal(false);
              }}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white"
            >
              Save Tariff Rate
            </button>
          </div>
        </div>
      )}

      {/* MODAL: Add Appliance */}
      {showAddModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSaveAppliance} className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Electronic Device</h3>
              <button type="button" onClick={() => setShowAddModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <button
              type="button"
              onClick={() => triggerOcrScan('wattage')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-3 text-xs font-bold text-emerald-500"
            >
              <Camera className="h-4 w-4" /> Scan Appliance Sticker (W / kW)
              {!isPremium && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] text-black">PRO</span>}
            </button>

            <div>
              <label className="text-xs text-slate-400">Device Name</label>
              <input
                type="text"
                required
                placeholder="e.g., Oil Filled Radiator"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm ${inputBg}`}
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Power Consumption (Watts)</label>
              <input
                type="number"
                required
                min={1}
                placeholder="e.g., 2000"
                value={newWattage}
                onChange={e => setNewWattage(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold ${inputBg}`}
              />
            </div>

            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white">
              Save Device
            </button>
          </form>
        </div>
      )}

      {/* MODAL: Privacy Cropper & On-Device OCR */}
      {rawImageSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Crop className="h-4 w-4 text-emerald-500" /> Crop Number Only
              </h3>
              <button onClick={() => setRawImageSrc(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <p className="text-[11px] text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Crop tightly around the {ocrTarget === 'tariff' ? 'rate (p/kWh)' : 'wattage (W)'}. Image stays 100% on your phone.
            </p>

            {/* Preview with Crop Overlay */}
            <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black">
              <img ref={imgRef} src={rawImageSrc} alt="Crop preview" className="max-h-60 w-full object-contain" />
              <div
                style={{
                  left: `${cropBox.x}%`,
                  top: `${cropBox.y}%`,
                  width: `${cropBox.w}%`,
                  height: `${cropBox.h}%`,
                }}
                className="pointer-events-none absolute border-2 border-emerald-400 bg-emerald-400/20"
              />
            </div>

            {/* Simple Crop Sliders */}
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label>
                Horizontal Pos
                <input
                  type="range"
                  min={0}
                  max={100 - cropBox.w}
                  value={cropBox.x}
                  onChange={e => setCropBox({ ...cropBox, x: Number(e.target.value) })}
                  className="w-full"
                />
              </label>
              <label>
                Vertical Pos
                <input
                  type="range"
                  min={0}
                  max={100 - cropBox.h}
                  value={cropBox.y}
                  onChange={e => setCropBox({ ...cropBox, y: Number(e.target.value) })}
                  className="w-full"
                />
              </label>
            </div>

            {ocrError && <p className="text-xs text-rose-400">{ocrError}</p>}

            <button
              disabled={isScanning}
              onClick={runCroppedOcr}
              className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {isScanning ? `Scanning Locally (${scanProgress}%)...` : 'Extract Number Locally'}
            </button>
          </div>
        </div>
      )}

      {/* MODAL: Premium Paywall (£2.49 One-Time) */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-6 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-500">
                <Crown className="h-3.5 w-3.5" /> WATTBUDGET PRO
              </span>
              <button onClick={() => setShowPaywall(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <h3 className="text-xl font-extrabold">Scan Bills & Track Unlimited Devices</h3>
            <p className="text-xs text-slate-400">
              Free accounts include up to 3 manual devices. Upgrade once to unlock full automation—no monthly subscription.
            </p>

            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Instant Camera & Screenshot OCR Scanner</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Unlimited Saved Appliances</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Off-Peak / Night Tariff Presets</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> 100% Private On-Device Processing</li>
            </ul>

            <button
              onClick={handlePurchasePremium}
              className="w-full rounded-xl bg-amber-500 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-400"
            >
              Unlock Forever — {sym}2.49 One-Time
            </button>
          </div>
        </div>
      )}

      {/* MODAL: Legal Docs */}
      {legalDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className={`max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl border p-5 space-y-3 text-xs leading-relaxed ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {legalDoc === 'privacy' ? 'UK & EU GDPR Privacy Policy' : 'Terms & Cost Estimate Disclaimer'}
              </h3>
              <button onClick={() => setLegalDoc(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            {legalDoc === 'privacy' ? (
              <p className="text-slate-400">
                WattBudget operates strictly on-device. All appliance wattages, tariffs, and settings are stored locally in your browser/device storage. When you use the Pro OCR scanner, optical text recognition runs locally on your own processor—no photos or personal bill details are ever uploaded to external servers. You may erase all stored data at any time via Settings.
              </p>
            ) : (
              <p className="text-slate-400">
                Cost calculations are mathematical estimates for personal budgeting only. Actual energy usage varies due to appliance thermostats, cycling, standing charges, and tariff changes. Always verify extracted OCR figures manually. Nothing excludes statutory consumer rights under UK or EU law.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}