import React, { useState, useEffect, useRef } from 'react';
import Tesseract from 'tesseract.js';
import {
  Zap, Plus, Camera, Image as ImageIcon, Trash2, Settings, Crown, Clock,
  Sun, Moon, Check, X, ShieldCheck, FileText, AlertTriangle, Crop, HelpCircle
} from 'lucide-react';

interface Appliance {
  id: string;
  name: string;
  wattage: number;
  hours: number;
  minutes: number;
}

type TariffMode = 'peak' | 'standard' | 'offpeak';
type CropBox = { x: number; y: number; w: number; h: number };
type DragAction = null | 'move' | 'nw' | 'ne' | 'sw' | 'se';

const DEFAULT_APPLIANCES: Appliance[] = [
  { id: '1', name: '2kW Fan Heater', wattage: 2000, hours: 2, minutes: 30 },
  { id: '2', name: 'Dehumidifier', wattage: 280, hours: 6, minutes: 0 },
];

export default function App() {
  // Persistent State (100% Local Storage)
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('wb_dark') === 'true');
  const [currency, setCurrency] = useState<'GBP' | 'EUR'>(() => (localStorage.getItem('wb_curr') as 'GBP' | 'EUR') || 'GBP');

  const [peakRate, setPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_peak') || '28.49'));
  const [standardRate, setStandardRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_std') || '24.50'));
  const [offPeakRate, setOffPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_offpeak') || '8.57'));
  const [tariffMode, setTariffMode] = useState<TariffMode>(() => (localStorage.getItem('wb_tmode') as TariffMode) || 'peak');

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
  const [showWattHelp, setShowWattHelp] = useState<boolean>(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  // Add Appliance Form
  const [newName, setNewName] = useState('');
  const [newWattage, setNewWattage] = useState('');

  // Tariff Edit Form (Peak / Standard / Off-Peak)
  const [editTier, setEditTier] = useState<TariffMode>('peak');
  const [tempPeak, setTempPeak] = useState(peakRate.toString());
  const [tempStandard, setTempStandard] = useState(standardRate.toString());
  const [tempOffPeak, setTempOffPeak] = useState(offPeakRate.toString());

  // On-Device OCR & Interactive Crop State
  const [ocrTarget, setOcrTarget] = useState<'tariff' | 'wattage' | null>(null);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState<CropBox>({ x: 15, y: 25, w: 70, h: 40 });
  const [dragAction, setDragAction] = useState<DragAction>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cropContainerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragStartRef = useRef<{ clientX: number; clientY: number; box: CropBox } | null>(null);

  // Sync to localStorage
  useEffect(() => { localStorage.setItem('wb_dark', String(darkMode)); }, [darkMode]);
  useEffect(() => { localStorage.setItem('wb_curr', currency); }, [currency]);
  useEffect(() => { localStorage.setItem('wb_peak', String(peakRate)); }, [peakRate]);
  useEffect(() => { localStorage.setItem('wb_std', String(standardRate)); }, [standardRate]);
  useEffect(() => { localStorage.setItem('wb_offpeak', String(offPeakRate)); }, [offPeakRate]);
  useEffect(() => { localStorage.setItem('wb_tmode', tariffMode); }, [tariffMode]);
  useEffect(() => { localStorage.setItem('wb_budget', String(weeklyBudget)); }, [weeklyBudget]);
  useEffect(() => { localStorage.setItem('wb_pro', String(isPremium)); }, [isPremium]);
  useEffect(() => { localStorage.setItem('wb_appliances', JSON.stringify(appliances)); }, [appliances]);

  const sym = currency === 'GBP' ? '£' : '€';
  const subUnit = currency === 'GBP' ? 'p/kWh' : 'c/kWh';
  const activeRate =
    tariffMode === 'peak' ? peakRate : tariffMode === 'offpeak' ? offPeakRate : standardRate;
  const tariffLabel =
    tariffMode === 'peak' ? 'Peak' : tariffMode === 'offpeak' ? 'Off-Peak / Saving' : 'Standard';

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

  // Camera vs Gallery / File Picker (PRO Gated)
  const triggerScanSource = (target: 'tariff' | 'wattage', source: 'camera' | 'gallery') => {
    if (!isPremium) {
      setShowPaywall(true);
      return;
    }
    setOcrTarget(target);
    setOcrError(null);
    if (source === 'camera') {
      cameraInputRef.current?.click();
    } else {
      galleryInputRef.current?.click();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawImageSrc(reader.result as string);
      setCropBox({ x: 15, y: 25, w: 70, h: 40 });
      setOcrError(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Interactive Manual Drag & Corner Resize on Crop Box
  const startCropDrag = (
    e: React.PointerEvent,
    action: Exclude<DragAction, null>
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragAction(action);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      box: { ...cropBox },
    };
  };

  const moveCropDrag = (e: React.PointerEvent) => {
    if (!dragAction || !dragStartRef.current || !cropContainerRef.current) return;
    const rect = cropContainerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - dragStartRef.current.clientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragStartRef.current.clientY) / rect.height) * 100;
    const start = dragStartRef.current.box;
    const minSize = 14;

    if (dragAction === 'move') {
      const nextX = Math.max(0, Math.min(100 - start.w, start.x + dxPct));
      const nextY = Math.max(0, Math.min(100 - start.h, start.y + dyPct));
      setCropBox({ ...start, x: nextX, y: nextY });
      return;
    }

    let { x, y, w, h } = start;
    if (dragAction.includes('e')) {
      w = Math.max(minSize, Math.min(100 - x, start.w + dxPct));
    }
    if (dragAction.includes('s')) {
      h = Math.max(minSize, Math.min(100 - y, start.h + dyPct));
    }
    if (dragAction.includes('w')) {
      const maxLeft = start.x + start.w - minSize;
      const nextX = Math.max(0, Math.min(maxLeft, start.x + dxPct));
      w = start.w + (start.x - nextX);
      x = nextX;
    }
    if (dragAction.includes('n')) {
      const maxTop = start.y + start.h - minSize;
      const nextY = Math.max(0, Math.min(maxTop, start.y + dyPct));
      h = start.h + (start.y - nextY);
      y = nextY;
    }
    setCropBox({ x, y, w, h });
  };

  const endCropDrag = () => {
    setDragAction(null);
    dragStartRef.current = null;
  };

  // Crop image using manually dragged box & run 100% On-Device Tesseract OCR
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
      const sw = Math.max(24, (cropBox.w / 100) * img.naturalWidth);
      const sh = Math.max(24, (cropBox.h / 100) * img.naturalHeight);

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

      const rawText = result.data.text;

      if (ocrTarget === 'tariff') {
        const lower = rawText.toLowerCase();
        const matches = [...rawText.matchAll(/(\d{1,2}\.\d{1,4})\s*(?:p|pence|c|cents|\/kwh)?/gi)]
          .map(m => ({ val: parseFloat(m[1]), index: m.index ?? 0 }))
          .filter(item => item.val > 0 && item.val < 200);

        if (matches.length > 0) {
          // If multiple rates appear (e.g. peak + off-peak/saving), classify by nearby labels
          if (matches.length >= 2) {
            const sortedByRate = [...matches].sort((a, b) => b.val - a.val);
            const highest = sortedByRate[0].val;
            const lowest = sortedByRate[sortedByRate.length - 1].val;
            setTempPeak(highest.toString());
            setTempOffPeak(lowest.toString());
            if (lower.includes('off-peak') || lower.includes('off peak') || lower.includes('saving')) {
              setEditTier('offpeak');
            } else if (lower.includes('peak')) {
              setEditTier('peak');
            } else {
              setEditTier(editTier);
            }
          } else {
            const valStr = matches[0].val.toString();
            const contextSnippet = lower.slice(Math.max(0, matches[0].index - 35), matches[0].index + 35);
            if (contextSnippet.includes('off-peak') || contextSnippet.includes('off peak') || contextSnippet.includes('saving')) {
              setTempOffPeak(valStr);
              setEditTier('offpeak');
            } else if (contextSnippet.includes('peak')) {
              setTempPeak(valStr);
              setEditTier('peak');
            } else if (editTier === 'offpeak') {
              setTempOffPeak(valStr);
            } else if (editTier === 'standard') {
              setTempStandard(valStr);
            } else {
              setTempPeak(valStr);
            }
          }
          setRawImageSrc(null);
        } else {
          setOcrError('Could not detect a rate. Drag the box closer to the p/kWh number.');
        }
      } else if (ocrTarget === 'wattage') {
        const kwMatches = [...rawText.matchAll(/(\d+(?:\.\d+)?)\s*k\s*w/gi)].map(m =>
          Math.round(parseFloat(m[1]) * 1000)
        );
        const wMatches = [...rawText.matchAll(/(\d{2,4}(?:\.\d+)?)\s*w(?:att)?s?\b/gi)].map(m =>
          Math.round(parseFloat(m[1]))
        );
        const candidates = [...kwMatches, ...wMatches].filter(n => n >= 1 && n <= 15000);

        if (candidates.length > 0) {
          setNewWattage(Math.max(...candidates).toString());
          setRawImageSrc(null);
        } else {
          setOcrError('Could not detect wattage. Drag the box tightly around the W or kW label.');
        }
      }
    } catch {
      setOcrError('Local scan failed. Please type the number manually.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveTariffs = () => {
    const p = parseFloat(tempPeak);
    const s = parseFloat(tempStandard);
    const o = parseFloat(tempOffPeak);
    if (!isNaN(p) && p > 0) setPeakRate(p);
    if (!isNaN(s) && s > 0) setStandardRate(s);
    if (!isNaN(o) && o > 0) setOffPeakRate(o);
    setTariffMode(editTier);
    setShowTariffModal(false);
  };

  // Payment Placeholder
  const handlePurchasePremium = () => {
    setIsPremium(true);
    setShowPaywall(false);
    alert('Premium Unlocked! Unlimited appliances and camera/gallery OCR scanning are now active.');
  };

  const handleWipeAllData = () => {
    if (window.confirm('Delete all saved appliances, tariffs, and settings from this device?')) {
      localStorage.clear();
      setAppliances(DEFAULT_APPLIANCES);
      setPeakRate(28.49);
      setStandardRate(24.5);
      setOffPeakRate(8.57);
      setTariffMode('peak');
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
      {/* Separate Camera Capture Input & Photo/File Picker Input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={galleryInputRef}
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
            {/* Tariff Card with Peak / Standard / Off-Peak Differentiation */}
            <section className={`rounded-2xl border p-4 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Active Rate ({tariffLabel})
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
                    setEditTier(tariffMode);
                    setTempPeak(peakRate.toString());
                    setTempStandard(standardRate.toString());
                    setTempOffPeak(offPeakRate.toString());
                    setShowTariffModal(true);
                  }}
                  className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  Edit / Scan Rate
                </button>
              </div>

              {/* 3-Way Tariff Mode Switcher: Peak / Standard / Off-Peak */}
              <div className="mt-3 border-t border-slate-500/15 pt-3">
                <span className="mb-2 block text-xs text-slate-400">Select Tariff Period:</span>
                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  <button
                    onClick={() => setTariffMode('peak')}
                    className={`flex flex-col rounded-lg px-2 py-1.5 font-semibold ${
                      tariffMode === 'peak' ? 'bg-amber-500 text-slate-950' : 'bg-slate-500/10 text-slate-400'
                    }`}
                  >
                    <span>Peak</span>
                    <span className="text-[11px] opacity-90">{peakRate}p</span>
                  </button>

                  <button
                    onClick={() => setTariffMode('standard')}
                    className={`flex flex-col rounded-lg px-2 py-1.5 font-semibold ${
                      tariffMode === 'standard' ? 'bg-emerald-500 text-white' : 'bg-slate-500/10 text-slate-400'
                    }`}
                  >
                    <span>Standard</span>
                    <span className="text-[11px] opacity-90">{standardRate}p</span>
                  </button>

                  <button
                    onClick={() => (isPremium ? setTariffMode('offpeak') : setShowPaywall(true))}
                    className={`flex flex-col rounded-lg px-2 py-1.5 font-semibold ${
                      tariffMode === 'offpeak' ? 'bg-sky-500 text-white' : 'bg-slate-500/10 text-slate-400'
                    }`}
                  >
                    <span className="flex items-center justify-center gap-1">
                      Off-Peak {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
                    </span>
                    <span className="text-[11px] opacity-90">{offPeakRate}p</span>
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
                        active ? 'border-emerald-500 bg-emerald-500/10' : cardBg
                      }`}
                    >
                      <div className="text-sm font-bold">{app.name}</div>
                      <div className="text-xs text-slate-400">
                        <span className="font-bold text-emerald-500">{app.wattage}W</span> • {sym}{calcHourlyCost(app.wattage).toFixed(2)}/hr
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
                      Power Rating:{' '}
                      <strong className="text-base font-extrabold text-emerald-500">
                        {selectedApp.wattage}W
                      </strong>{' '}
                      <span className="font-semibold text-amber-500">
                        ({(selectedApp.wattage / 1000).toFixed(2)} kW)
                      </span>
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
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={24}
                        value={selectedApp.hours}
                        onChange={e => updateApplianceTime(selectedApp.id, 'hours', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-3 pr-14 text-lg font-bold focus:border-emerald-500 focus:outline-none ${inputBg}`}
                      />
                      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                        Hours
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={selectedApp.minutes}
                        onChange={e => updateApplianceTime(selectedApp.id, 'minutes', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-3 pr-14 text-lg font-bold focus:border-emerald-500 focus:outline-none ${inputBg}`}
                      />
                      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                        Mins
                      </span>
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

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-slate-400">Peak ({subUnit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={peakRate}
                    onChange={e => setPeakRate(parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputBg}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Standard ({subUnit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={standardRate}
                    onChange={e => setStandardRate(parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputBg}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Off-Peak ({subUnit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={offPeakRate}
                    onChange={e => setOffPeakRate(parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputBg}`}
                  />
                </div>
              </div>
            </div>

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

      {/* MODAL: Edit Peak / Standard / Off-Peak Tariff */}
      {showTariffModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Electricity Tariffs ({subUnit})</h3>
              <button onClick={() => setShowTariffModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            {/* Take Photo vs Choose Screenshot/Image */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => triggerScanSource('tariff', 'camera')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2.5 text-xs font-bold text-emerald-500"
              >
                <Camera className="h-4 w-4" /> Take Photo
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
              <button
                onClick={() => triggerScanSource('tariff', 'gallery')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 py-2.5 text-xs font-bold text-sky-400"
              >
                <ImageIcon className="h-4 w-4" /> Pick Image
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
            </div>

            {/* Choose Which Tariff Tier Applies Now */}
            <div>
              <span className="text-xs text-slate-400">Active Tariff Tier:</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-xs">
                {(['peak', 'standard', 'offpeak'] as TariffMode[]).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setEditTier(mode)}
                    className={`rounded-lg py-1.5 font-bold capitalize ${
                      editTier === mode ? 'bg-emerald-500 text-white' : inputBg
                    }`}
                  >
                    {mode === 'offpeak' ? 'Off-Peak' : mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="text-xs font-semibold text-amber-500">Peak Rate ({subUnit})</label>
                <input
                  type="number"
                  step="0.01"
                  value={tempPeak}
                  onChange={e => setTempPeak(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-emerald-500">Standard / Regular Rate ({subUnit})</label>
                <input
                  type="number"
                  step="0.01"
                  value={tempStandard}
                  onChange={e => setTempStandard(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-sky-400">Off-Peak / Saving Rate ({subUnit})</label>
                <input
                  type="number"
                  step="0.01"
                  value={tempOffPeak}
                  onChange={e => setTempOffPeak(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                />
              </div>
            </div>

            <button
              onClick={handleSaveTariffs}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white"
            >
              Save Tariff Rates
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

            {/* Take Photo vs Choose Image */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => triggerScanSource('wattage', 'camera')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2.5 text-xs font-bold text-emerald-500"
              >
                <Camera className="h-4 w-4" /> Take Photo
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
              <button
                type="button"
                onClick={() => triggerScanSource('wattage', 'gallery')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 py-2.5 text-xs font-bold text-sky-400"
              >
                <ImageIcon className="h-4 w-4" /> Pick Image
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400">Device Name</label>
              <input
                type="text"
                required
                placeholder="e.g., Fan Heater or Laptop"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm ${inputBg}`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-emerald-500">
                  Power Consumption (Watts / W)
                </label>
                <button
                  type="button"
                  onClick={() => setShowWattHelp(true)}
                  className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-500"
                  title="Where to find wattage"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> What to look for?
                </button>
              </div>
              <input
                type="number"
                required
                min={1}
                placeholder="e.g., 130 or 2000"
                value={newWattage}
                onChange={e => setNewWattage(e.target.value)}
                className={`mt-1 w-full rounded-xl border px-3.5 py-2.5 text-base font-extrabold text-emerald-500 ${inputBg}`}
              />
            </div>

            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white">
              Save Device
            </button>
          </form>
        </div>
      )}

      {/* MODAL: "?" Wattage Helper Guide */}
      {showWattHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-5 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <HelpCircle className="h-4 w-4 text-amber-500" /> Finding Appliance Wattage
              </h3>
              <button onClick={() => setShowWattHelp(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <p className="text-xs text-slate-400">
              Look on the rating sticker on the back/bottom of the appliance or power brick for a number ending in{' '}
              <strong className="text-emerald-500">W</strong> (Watts) or <strong className="text-amber-500">kW</strong> (Kilowatts).
            </p>

            {/* Visual Reference Diagram */}
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-slate-200 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>EXAMPLE RATING LABEL</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  TARGET VALUE
                </span>
              </div>
              <div className="rounded-lg border border-dashed border-slate-600 p-2.5 space-y-1 font-mono text-[11px]">
                <div>INPUT: 100-240V~ 2.5A 50-60Hz</div>
                <div className="flex items-center justify-between rounded bg-emerald-500/20 border border-emerald-400 px-2 py-1 text-emerald-300 font-bold">
                  <span>OUTPUT: 19.5V = 6.7A / 130.0W</span>
                  <span>← Enter 130</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Tip: If a heater says 2.0 kW, enter 2000 (1 kW = 1000 W).
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowWattHelp(false)}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* MODAL: Interactive Manual Drag/Resize Cropper & On-Device OCR */}
      {rawImageSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Crop className="h-4 w-4 text-emerald-500" /> Drag Box to Crop
              </h3>
              <button onClick={() => setRawImageSrc(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <p className="text-[11px] text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Drag the box or pull its corners around the{' '}
              {ocrTarget === 'tariff' ? 'rate (p/kWh)' : 'wattage (W / kW)'} only. Stays 100% on your phone.
            </p>

            {/* Interactive Touch/Pointer Crop Canvas */}
            <div
              ref={cropContainerRef}
              onPointerMove={moveCropDrag}
              onPointerUp={endCropDrag}
              onPointerCancel={endCropDrag}
              className="relative max-h-64 w-full select-none overflow-hidden rounded-xl border border-slate-700 bg-black touch-none"
            >
              <img
                ref={imgRef}
                src={rawImageSrc}
                alt="Crop preview"
                draggable={false}
                className="max-h-64 w-full object-contain pointer-events-none"
              />

              {/* Draggable Crop Box */}
              <div
                onPointerDown={e => startCropDrag(e, 'move')}
                style={{
                  left: `${cropBox.x}%`,
                  top: `${cropBox.y}%`,
                  width: `${cropBox.w}%`,
                  height: `${cropBox.h}%`,
                }}
                className="absolute cursor-move border-2 border-emerald-400 bg-emerald-400/20"
              >
                {/* Corner Resize Handles */}
                <span
                  onPointerDown={e => startCropDrag(e, 'nw')}
                  className="absolute -left-2 -top-2 h-4 w-4 cursor-nwse-resize rounded-full bg-emerald-400 border border-black"
                />
                <span
                  onPointerDown={e => startCropDrag(e, 'ne')}
                  className="absolute -right-2 -top-2 h-4 w-4 cursor-nesw-resize rounded-full bg-emerald-400 border border-black"
                />
                <span
                  onPointerDown={e => startCropDrag(e, 'sw')}
                  className="absolute -bottom-2 -left-2 h-4 w-4 cursor-nesw-resize rounded-full bg-emerald-400 border border-black"
                />
                <span
                  onPointerDown={e => startCropDrag(e, 'se')}
                  className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full bg-emerald-400 border border-black"
                />
              </div>
            </div>

            {ocrError && <p className="text-xs text-rose-400">{ocrError}</p>}

            <button
              disabled={isScanning}
              onClick={runCroppedOcr}
              className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {isScanning ? `Scanning Locally (${scanProgress}%)...` : 'Scan Cropped Area'}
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
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Take Photo or Pick Image OCR Scanner</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Unlimited Saved Appliances</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Peak, Standard & Off-Peak / Saving Tariffs</li>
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
                {legalDoc === 'privacy' ? 'UK & EU GDPR Privacy Policy' : 'Terms & Cost Estimate Waiver'}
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