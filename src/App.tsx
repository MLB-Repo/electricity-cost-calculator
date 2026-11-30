import React, { useState, useEffect, useRef } from 'react';
import Tesseract from 'tesseract.js';
import {
  Zap, Plus, Camera, Image as ImageIcon, Trash2, Settings, Crown, Clock,
  Sun, Moon, Check, X, ShieldCheck, FileText, HelpCircle, ArrowLeftRight, Crop
} from 'lucide-react';

interface Appliance {
  id: string;
  name: string;
  wattage: number;
  hours: number;
  minutes: number;
}

type TariffStructure = 'dual' | 'single';
type ActivePeriod = 'peak' | 'offpeak' | 'single';
type CropBox = { x: number; y: number; w: number; h: number };
type DragMode = null | 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface CandidateRate {
  value: number;
  hint: 'peak' | 'offpeak' | 'unknown';
  rawSnippet: string;
}

const DEFAULT_APPLIANCES: Appliance[] = [
  { id: '1', name: '2kW Fan Heater', wattage: 2000, hours: 2, minutes: 30 },
  { id: '2', name: 'Dehumidifier', wattage: 280, hours: 6, minutes: 0 },
];

const PEAK_KEYWORDS = ['peak', 'day', 'day unit', 'high', 'on-peak', 'on peak', 'evening'];
const OFFPEAK_KEYWORDS = ['off-peak', 'off peak', 'night', 'night unit', 'low', 'saving', 'economy', 'overnight'];
const IGNORE_LINE_KEYWORDS = [
  'standing', '/day', 'per day', 'mpan', 'meter id', 'account', 'sort code',
  'vat', 'total charges', 'fuel mix', 'co2', 'radioactive', 'estimated', 'read'
];

export default function App() {
  // Persistent State (100% Local Storage)
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('wb_dark') === 'true');
  const [currency, setCurrency] = useState<'GBP' | 'EUR'>(() => (localStorage.getItem('wb_curr') as 'GBP' | 'EUR') || 'GBP');

  const [tariffStructure, setTariffStructure] = useState<TariffStructure>(
    () => (localStorage.getItem('wb_tstruct') as TariffStructure) || 'dual'
  );
  const [peakRate, setPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_peak') || '28.49'));
  const [offPeakRate, setOffPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_offpeak') || '8.57'));
  const [singleRate, setSingleRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_single') || '24.50'));
  const [activePeriod, setActivePeriod] = useState<ActivePeriod>(
    () => (localStorage.getItem('wb_aperiod') as ActivePeriod) || 'peak'
  );

  // Pro Tariff Switch Comparison State
  const [switchStructure, setSwitchStructure] = useState<TariffStructure>(
    () => (localStorage.getItem('wb_sw_struct') as TariffStructure) || 'dual'
  );
  const [switchPeakRate, setSwitchPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_sw_peak') || '26.00'));
  const [switchOffPeakRate, setSwitchOffPeakRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_sw_off') || '7.50'));
  const [switchSingleRate, setSwitchSingleRate] = useState<number>(() => parseFloat(localStorage.getItem('wb_sw_single') || '23.00'));
  const [switchPeriod, setSwitchPeriod] = useState<ActivePeriod>(
    () => (localStorage.getItem('wb_sw_period') as ActivePeriod) || 'peak'
  );
  const [showSwitchCompare, setShowSwitchCompare] = useState<boolean>(false);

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

  // Tariff Modal Draft State
  const [draftStructure, setDraftStructure] = useState<TariffStructure>(tariffStructure);
  const [draftPeak, setDraftPeak] = useState(peakRate.toString());
  const [draftOffPeak, setDraftOffPeak] = useState(offPeakRate.toString());
  const [draftSingle, setDraftSingle] = useState(singleRate.toString());
  const [draftPeriod, setDraftPeriod] = useState<ActivePeriod>(activePeriod);
  const [detectedRates, setDetectedRates] = useState<CandidateRate[]>([]);

  // Draggable Cropper Modal State
  const [ocrTarget, setOcrTarget] = useState<'tariff' | 'wattage' | null>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState<CropBox>({ x: 12, y: 25, w: 76, h: 36 });
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string>('');
  const [ocrFeedback, setOcrFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragOriginRef = useRef<{ clientX: number; clientY: number; box: CropBox } | null>(null);

  // Sync to localStorage
  useEffect(() => { localStorage.setItem('wb_dark', String(darkMode)); }, [darkMode]);
  useEffect(() => { localStorage.setItem('wb_curr', currency); }, [currency]);
  useEffect(() => { localStorage.setItem('wb_tstruct', tariffStructure); }, [tariffStructure]);
  useEffect(() => { localStorage.setItem('wb_peak', String(peakRate)); }, [peakRate]);
  useEffect(() => { localStorage.setItem('wb_offpeak', String(offPeakRate)); }, [offPeakRate]);
  useEffect(() => { localStorage.setItem('wb_single', String(singleRate)); }, [singleRate]);
  useEffect(() => { localStorage.setItem('wb_aperiod', activePeriod); }, [activePeriod]);
  useEffect(() => { localStorage.setItem('wb_sw_struct', switchStructure); }, [switchStructure]);
  useEffect(() => { localStorage.setItem('wb_sw_peak', String(switchPeakRate)); }, [switchPeakRate]);
  useEffect(() => { localStorage.setItem('wb_sw_off', String(switchOffPeakRate)); }, [switchOffPeakRate]);
  useEffect(() => { localStorage.setItem('wb_sw_single', String(switchSingleRate)); }, [switchSingleRate]);
  useEffect(() => { localStorage.setItem('wb_sw_period', switchPeriod); }, [switchPeriod]);
  useEffect(() => { localStorage.setItem('wb_budget', String(weeklyBudget)); }, [weeklyBudget]);
  useEffect(() => { localStorage.setItem('wb_pro', String(isPremium)); }, [isPremium]);
  useEffect(() => { localStorage.setItem('wb_appliances', JSON.stringify(appliances)); }, [appliances]);

  const sym = currency === 'GBP' ? '£' : '€';
  const subUnit = currency === 'GBP' ? 'p/kWh' : 'c/kWh';

  const getRateForConfig = (
    structure: TariffStructure,
    period: ActivePeriod,
    pRate: number,
    oRate: number,
    sRate: number
  ) => {
    if (structure === 'single') return sRate;
    return period === 'offpeak' ? oRate : pRate;
  };

  const activeRate = getRateForConfig(tariffStructure, activePeriod, peakRate, offPeakRate, singleRate);
  const activeRateLabel =
    tariffStructure === 'single'
      ? 'Standard / Regular'
      : activePeriod === 'offpeak'
      ? 'Off-Peak / Night'
      : 'Peak / Day';

  const switchActiveRate = getRateForConfig(
    switchStructure,
    switchPeriod,
    switchPeakRate,
    switchOffPeakRate,
    switchSingleRate
  );

  const selectedApp = appliances.find(a => a.id === selectedId) || appliances[0];

  const calcHourlyAtRate = (watts: number, ratePence: number) => (watts / 1000) * (ratePence / 100);
  const calcSessionAtRate = (app: Appliance, ratePence: number) => {
    const totalHours = (app.hours || 0) + (app.minutes || 0) / 60;
    return calcHourlyAtRate(app.wattage, ratePence) * totalHours;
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
    setOcrFeedback(null);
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

  const openTariffModal = () => {
    setDraftStructure(tariffStructure);
    setDraftPeak(peakRate.toString());
    setDraftOffPeak(offPeakRate.toString());
    setDraftSingle(singleRate.toString());
    setDraftPeriod(tariffStructure === 'single' ? 'single' : activePeriod === 'single' ? 'peak' : activePeriod);
    setDetectedRates([]);
    setOcrFeedback(null);
    setShowTariffModal(true);
  };

  const handleSaveTariffs = () => {
    const p = parseFloat(draftPeak);
    const o = parseFloat(draftOffPeak);
    const s = parseFloat(draftSingle);
    if (!isNaN(p) && p > 0) setPeakRate(p);
    if (!isNaN(o) && o > 0) setOffPeakRate(o);
    if (!isNaN(s) && s > 0) setSingleRate(s);
    setTariffStructure(draftStructure);
    setActivePeriod(draftStructure === 'single' ? 'single' : draftPeriod === 'single' ? 'peak' : draftPeriod);
    setShowTariffModal(false);
  };

  // Start dragging the box or any corner on touch/mouse
  const handlePointerDown = (e: React.PointerEvent, mode: Exclude<DragMode, null>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragMode(mode);
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      box: { ...cropBox },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragMode || !dragOriginRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = ((e.clientX - dragOriginRef.current.clientX) / rect.width) * 100;
    const dy = ((e.clientY - dragOriginRef.current.clientY) / rect.height) * 100;
    const start = dragOriginRef.current.box;
    const minDim = 12;

    if (dragMode === 'move') {
      const x = Math.max(0, Math.min(100 - start.w, start.x + dx));
      const y = Math.max(0, Math.min(100 - start.h, start.y + dy));
      setCropBox({ ...start, x, y });
      return;
    }

    let { x, y, w, h } = start;
    if (dragMode.includes('e')) {
      w = Math.max(minDim, Math.min(100 - x, start.w + dx));
    }
    if (dragMode.includes('s')) {
      h = Math.max(minDim, Math.min(100 - y, start.h + dy));
    }
    if (dragMode.includes('w')) {
      const maxX = start.x + start.w - minDim;
      const nextX = Math.max(0, Math.min(maxX, start.x + dx));
      w = start.w + (start.x - nextX);
      x = nextX;
    }
    if (dragMode.includes('n')) {
      const maxY = start.y + start.h - minDim;
      const nextY = Math.max(0, Math.min(maxY, start.y + dy));
      h = start.h + (start.y - nextY);
      y = nextY;
    }
    setCropBox({ x, y, w, h });
  };

  const handlePointerUp = () => {
    setDragMode(null);
    dragOriginRef.current = null;
  };

  // Crop the actual displayed image region using object-contain bounds so the box matches what you see
  const buildCroppedCanvas = (src: string, box: CropBox): Promise<HTMLCanvasElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const container = stageRef.current;
        const cw = container?.clientWidth || img.naturalWidth;
        const ch = container?.clientHeight || img.naturalHeight;

        const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const boxAspect = cw / Math.max(1, ch);

        let drawW = cw;
        let drawH = ch;
        let offsetX = 0;
        let offsetY = 0;

        if (imgAspect > boxAspect) {
          drawH = cw / imgAspect;
          offsetY = (ch - drawH) / 2;
        } else {
          drawW = ch * imgAspect;
          offsetX = (cw - drawW) / 2;
        }

        const selLeft = (box.x / 100) * cw;
        const selTop = (box.y / 100) * ch;
        const selRight = ((box.x + box.w) / 100) * cw;
        const selBottom = ((box.y + box.h) / 100) * ch;

        const clampedLeft = Math.max(offsetX, Math.min(offsetX + drawW, selLeft));
        const clampedTop = Math.max(offsetY, Math.min(offsetY + drawH, selTop));
        const clampedRight = Math.max(offsetX, Math.min(offsetX + drawW, selRight));
        const clampedBottom = Math.max(offsetY, Math.min(offsetY + drawH, selBottom));

        const sx = ((clampedLeft - offsetX) / Math.max(1, drawW)) * img.naturalWidth;
        const sy = ((clampedTop - offsetY) / Math.max(1, drawH)) * img.naturalHeight;
        const sw = Math.max(24, ((clampedRight - clampedLeft) / Math.max(1, drawW)) * img.naturalWidth);
        const sh = Math.max(24, ((clampedBottom - clampedTop) / Math.max(1, drawH)) * img.naturalHeight);

        const targetWidth = Math.max(sw, 1800);
        const scale = Math.min(3, targetWidth / Math.max(1, sw));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(sw * scale);
        canvas.height = Math.round(sh * scale);

        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unsupported'));
        ctx.filter = 'contrast(1.3) brightness(1.05)';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = () => reject(new Error('Image load error'));
      img.src = src;
    });

  const parseTariffFromOcr = (fullText: string) => {
    const lines = fullText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const candidates: CandidateRate[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lower = line.toLowerCase();

      if (IGNORE_LINE_KEYWORDS.some(kw => lower.includes(kw))) continue;
      if (lower.includes('electricity charges') || lower.includes('gas charges') || lower.includes('subtotal')) continue;

      const nearbyText = `${lines[i - 1] || ''} ${line} ${lines[i + 1] || ''}`.toLowerCase();
      const withoutCurrency = line.replace(/[£€$]\s*\d+(?:\.\d+)?/g, ' ');

      const explicitMatches = [
        ...withoutCurrency.matchAll(/\b(\d{1,2}\.\d{1,4})\s*(?:p\b|pence|c\b|cents|\/kwh|kwh)?/gi),
      ];

      for (const m of explicitMatches) {
        const val = parseFloat(m[1]);
        if (isNaN(val) || val < 1.5 || val > 95) continue;

        let hint: 'peak' | 'offpeak' | 'unknown' = 'unknown';
        if (OFFPEAK_KEYWORDS.some(kw => nearbyText.includes(kw))) {
          hint = 'offpeak';
        } else if (PEAK_KEYWORDS.some(kw => nearbyText.includes(kw))) {
          hint = 'peak';
        }

        if (!candidates.some(c => Math.abs(c.value - val) < 0.001 && c.hint === hint)) {
          candidates.push({
            value: val,
            hint,
            rawSnippet: line.slice(0, 36),
          });
        }
      }
    }

    setDetectedRates(candidates);
    const uniqueValues = [...new Set(candidates.map(c => c.value))];

    if (uniqueValues.length === 0) {
      setOcrFeedback({
        type: 'err',
        msg: 'No number detected inside the box—drag closer to the digits or type manually.',
      });
      return false;
    }

    if (uniqueValues.length === 1) {
      const onlyVal = uniqueValues[0];
      if (draftStructure === 'single') {
        setDraftSingle(onlyVal.toString());
      } else if (draftPeriod === 'offpeak') {
        setDraftOffPeak(onlyVal.toString());
      } else {
        setDraftPeak(onlyVal.toString());
      }
      setOcrFeedback({
        type: 'ok',
        msg: `Detected ${onlyVal}p. Verify before saving.`,
      });
      return true;
    }

    const peakCandidate =
      candidates.find(c => c.hint === 'peak') ||
      [...candidates].sort((a, b) => b.value - a.value)[0];

    const offPeakCandidate =
      candidates.find(c => c.hint === 'offpeak' && c.value !== peakCandidate.value) ||
      [...candidates]
        .filter(c => c.value !== peakCandidate.value)
        .sort((a, b) => a.value - b.value)[0];

    const highVal = Math.max(peakCandidate.value, offPeakCandidate?.value ?? peakCandidate.value);
    const lowVal = Math.min(peakCandidate.value, offPeakCandidate?.value ?? peakCandidate.value);

    setDraftStructure('dual');
    if (draftPeriod === 'single') setDraftPeriod('peak');
    setDraftPeak(highVal.toString());
    if (offPeakCandidate) setDraftOffPeak(lowVal.toString());

    setOcrFeedback({
      type: 'ok',
      msg: `Found ${highVal}p and ${lowVal}p. Tap any chip below to assign.`,
    });
    return true;
  };

  const parseWattageFromOcr = (fullText: string) => {
    const cleanText = fullText.replace(/(\d)\s*,\s*(\d)/g, '$1$2');
    const kwMatches = [...cleanText.matchAll(/\b(\d+(?:\.\d+)?)\s*k\s*w\b/gi)].map(m =>
      Math.round(parseFloat(m[1]) * 1000)
    );
    const wMatches = [...cleanText.matchAll(/\b(\d{1,4}(?:\.\d+)?)\s*w(?:att)?s?\b/gi)].map(m =>
      Math.round(parseFloat(m[1]))
    );
    const plainNumbers = [...cleanText.matchAll(/\b(\d{2,4}(?:\.\d+)?)\b/g)].map(m =>
      Math.round(parseFloat(m[1]))
    );

    const candidates = [...kwMatches, ...wMatches, ...plainNumbers].filter(n => n >= 5 && n <= 15000);

    if (candidates.length > 0) {
      const best = kwMatches[0] ?? wMatches[0] ?? Math.max(...candidates);
      setNewWattage(best.toString());
      setOcrFeedback({
        type: 'ok',
        msg: `Detected ${best}W. Double-check before saving.`,
      });
      return true;
    }

    setOcrFeedback({
      type: 'err',
      msg: 'Could not read wattage inside box—drag closer to the numbers or type manually.',
    });
    return false;
  };

  const triggerScanSource = (target: 'tariff' | 'wattage', source: 'camera' | 'gallery') => {
    if (!isPremium) {
      setShowPaywall(true);
      return;
    }
    setOcrTarget(target);
    setOcrFeedback(null);
    if (source === 'camera') {
      cameraInputRef.current?.click();
    } else {
      galleryInputRef.current?.click();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !ocrTarget) return;

    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result as string);
      setCropBox({ x: 12, y: 25, w: 76, h: 36 });
      setOcrFeedback(null);
    };
    reader.readAsDataURL(file);
  };

  const runDraggableCropScan = async () => {
    if (!cropImageSrc || !ocrTarget) return;

    setIsScanning(true);
    setScanStatus('Cropping selected area locally...');

    try {
      const canvas = await buildCroppedCanvas(cropImageSrc, cropBox);
      const result = await Tesseract.recognize(canvas, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            setScanStatus(`Scanning locally (${Math.round(m.progress * 100)}%)...`);
          }
        },
      });

      const matched =
        ocrTarget === 'tariff'
          ? parseTariffFromOcr(result.data.text)
          : parseWattageFromOcr(result.data.text);

      if (matched) {
        setCropImageSrc(null);
      }
    } catch {
      setOcrFeedback({
        type: 'err',
        msg: 'Local scan failed. Please enter the value manually.',
      });
    } finally {
      setIsScanning(false);
      setScanStatus('');
    }
  };

  const handlePurchasePremium = () => {
    setIsPremium(true);
    setShowPaywall(false);
    alert('Premium Unlocked! Unlimited appliances, OCR scanning, and Tariff Switch Comparison are active.');
  };

  const handleWipeAllData = () => {
    if (window.confirm('Delete all saved appliances, tariffs, and settings from this device?')) {
      localStorage.clear();
      setAppliances(DEFAULT_APPLIANCES);
      setTariffStructure('dual');
      setPeakRate(28.49);
      setOffPeakRate(8.57);
      setSingleRate(24.5);
      setActivePeriod('peak');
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
              <h1 className="text-lg font-bold leading-tight">Electricity Cost Calculator</h1>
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
                    Active Rate ({activeRateLabel})
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-emerald-500">
                      {activeRate.toFixed(2)}
                    </span>
                    <span className="text-sm font-medium text-slate-400">{subUnit}</span>
                  </div>
                </div>
                <button
                  onClick={openTariffModal}
                  className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  Edit / Scan Rate
                </button>
              </div>

              {tariffStructure === 'dual' ? (
                <div className="mt-3 border-t border-slate-500/15 pt-3">
                  <span className="mb-2 block text-xs text-slate-400">Dual-Rate Tariff Period:</span>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      onClick={() => setActivePeriod('peak')}
                      className={`flex flex-col rounded-lg px-3 py-2 font-semibold ${
                        activePeriod === 'peak' ? 'bg-amber-500 text-slate-950' : 'bg-slate-500/10 text-slate-400'
                      }`}
                    >
                      <span>Peak / Day</span>
                      <span className="text-xs font-extrabold">{peakRate.toFixed(2)}p</span>
                    </button>

                    <button
                      onClick={() => setActivePeriod('offpeak')}
                      className={`flex flex-col rounded-lg px-3 py-2 font-semibold ${
                        activePeriod === 'offpeak' ? 'bg-sky-500 text-white' : 'bg-slate-500/10 text-slate-400'
                      }`}
                    >
                      <span>Off-Peak / Night</span>
                      <span className="text-xs font-extrabold">{offPeakRate.toFixed(2)}p</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-center justify-between border-t border-slate-500/15 pt-3 text-xs text-slate-400">
                  <span>Single-Rate Tariff Active</span>
                  <span className="font-bold text-emerald-500">{singleRate.toFixed(2)}{subUnit}</span>
                </div>
              )}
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
                        <span className="font-extrabold text-emerald-500">{app.wattage}W</span> • {sym}{calcHourlyAtRate(app.wattage, activeRate).toFixed(2)}/hr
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
                      <span className="font-bold text-amber-500">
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

                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3.5 flex items-center justify-between">
                  <span className="text-sm font-medium">Running Cost Per Hour</span>
                  <span className="text-2xl font-extrabold text-emerald-500">
                    {sym}{calcHourlyAtRate(selectedApp.wattage, activeRate).toFixed(2)}<span className="text-xs font-normal">/hr</span>
                  </span>
                </div>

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

                {(() => {
                  const session = calcSessionAtRate(selectedApp, activeRate);
                  const weekly = session * 7;
                  const monthly = session * 30;
                  const budgetPct = Math.min(100, Math.round((weekly / Math.max(1, weeklyBudget)) * 100));

                  const newSession = calcSessionAtRate(selectedApp, switchActiveRate);
                  const newMonthly = newSession * 30;
                  const monthlyDiff = newMonthly - monthly;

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

                      {/* Paid Add-On: Tariff Switch Comparison */}
                      <div className="border-t border-slate-500/15 pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isPremium) {
                              setShowPaywall(true);
                              return;
                            }
                            setShowSwitchCompare(!showSwitchCompare);
                          }}
                          className="flex w-full items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs font-bold text-amber-500"
                        >
                          <span className="flex items-center gap-1.5">
                            <ArrowLeftRight className="h-4 w-4" />
                            Compare Tariff Switch for {selectedApp.name}
                          </span>
                          {!isPremium ? (
                            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] text-slate-950">PRO</span>
                          ) : (
                            <span>{showSwitchCompare ? 'Hide' : 'Open'}</span>
                          )}
                        </button>

                        {isPremium && showSwitchCompare && (
                          <div className={`mt-3 rounded-xl border p-3.5 space-y-3 text-xs ${inputBg}`}>
                            <div className="flex items-center justify-between">
                              <span className="font-bold">New / Upcoming Tariff</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSwitchStructure('dual');
                                    setSwitchPeriod('peak');
                                  }}
                                  className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                    switchStructure === 'dual' ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-300'
                                  }`}
                                >
                                  Dual
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSwitchStructure('single');
                                    setSwitchPeriod('single');
                                  }}
                                  className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                    switchStructure === 'single' ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-300'
                                  }`}
                                >
                                  Single
                                </button>
                              </div>
                            </div>

                            {switchStructure === 'dual' ? (
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[11px] text-amber-500">New Peak / Day ({subUnit})</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={switchPeakRate}
                                    onChange={e => setSwitchPeakRate(parseFloat(e.target.value) || 0)}
                                    className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] text-sky-400">New Off-Peak / Night ({subUnit})</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={switchOffPeakRate}
                                    onChange={e => setSwitchOffPeakRate(parseFloat(e.target.value) || 0)}
                                    className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                                  />
                                </div>
                                <div className="col-span-2 flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSwitchPeriod('peak')}
                                    className={`flex-1 rounded py-1 text-[11px] font-bold ${
                                      switchPeriod === 'peak' ? 'bg-amber-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                                    }`}
                                  >
                                    Peak ({switchPeakRate}p)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSwitchPeriod('offpeak')}
                                    className={`flex-1 rounded py-1 text-[11px] font-bold ${
                                      switchPeriod === 'offpeak' ? 'bg-sky-500 text-white' : 'bg-slate-700 text-slate-300'
                                    }`}
                                  >
                                    Off-Peak ({switchOffPeakRate}p)
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div>
                                <label className="text-[11px] text-emerald-500">New Single Rate ({subUnit})</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={switchSingleRate}
                                  onChange={e => setSwitchSingleRate(parseFloat(e.target.value) || 0)}
                                  className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                                />
                              </div>
                            )}

                            <div className="rounded-lg bg-slate-900/60 p-2.5 space-y-1">
                              <div className="flex justify-between">
                                <span className="text-slate-400">New 30-Day Cost:</span>
                                <span className="font-extrabold text-emerald-400">{sym}{newMonthly.toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Current 30-Day Cost:</span>
                                <span className="font-bold">{sym}{monthly.toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between border-t border-slate-700 pt-1">
                                <span className="text-slate-400">30-Day Difference:</span>
                                <span className={`font-extrabold ${monthlyDiff <= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {monthlyDiff <= 0
                                    ? `Save ${sym}${Math.abs(monthlyDiff).toFixed(2)}`
                                    : `+${sym}${monthlyDiff.toFixed(2)} more`}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}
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

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-amber-500">Peak / Day ({subUnit})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={peakRate}
                    onChange={e => setPeakRate(parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputBg}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-sky-400">Off-Peak / Night ({subUnit})</label>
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

      {/* MODAL: Edit Dual-Rate or Single-Rate Tariff + Detected Chips */}
      {showTariffModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className={`max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Electricity Tariff ({subUnit})</h3>
              <button onClick={() => setShowTariffModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => triggerScanSource('tariff', 'camera')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2.5 text-xs font-bold text-emerald-500 disabled:opacity-50"
              >
                <Camera className="h-4 w-4" /> Take Photo
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => triggerScanSource('tariff', 'gallery')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 py-2.5 text-xs font-bold text-sky-400 disabled:opacity-50"
              >
                <ImageIcon className="h-4 w-4" /> Pick Image
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
            </div>

            {ocrFeedback && (
              <p className={`text-xs ${ocrFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {ocrFeedback.msg}
              </p>
            )}

            {detectedRates.length > 0 && (
              <div className="rounded-xl border border-slate-500/20 p-2.5 space-y-2">
                <span className="block text-[11px] font-semibold text-slate-400">
                  Detected candidates (tap to set):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {detectedRates.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-1 rounded-lg bg-slate-500/10 px-2 py-1 text-[11px]">
                      <span className="font-extrabold">{item.value}p</span>
                      {draftStructure === 'dual' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setDraftPeak(item.value.toString())}
                            className="rounded bg-amber-500/20 px-1.5 py-0.5 font-bold text-amber-400"
                          >
                            Peak
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftOffPeak(item.value.toString())}
                            className="rounded bg-sky-500/20 px-1.5 py-0.5 font-bold text-sky-400"
                          >
                            Off-Peak
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDraftSingle(item.value.toString())}
                          className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-400"
                        >
                          Single
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <span className="text-xs text-slate-400">Tariff Type:</span>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setDraftStructure('dual');
                    if (draftPeriod === 'single') setDraftPeriod('peak');
                  }}
                  className={`rounded-lg py-2 font-bold ${
                    draftStructure === 'dual' ? 'bg-emerald-500 text-white' : inputBg
                  }`}
                >
                  Peak & Off-Peak
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftStructure('single');
                    setDraftPeriod('single');
                  }}
                  className={`rounded-lg py-2 font-bold ${
                    draftStructure === 'single' ? 'bg-emerald-500 text-white' : inputBg
                  }`}
                >
                  Single Rate
                </button>
              </div>
            </div>

            {draftStructure === 'dual' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="text-xs font-semibold text-amber-500">Peak / Day Rate ({subUnit})</label>
                  <input
                    type="number"
                    step="0.001"
                    value={draftPeak}
                    onChange={e => setDraftPeak(e.target.value)}
                    className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-sky-400">Off-Peak / Night Rate ({subUnit})</label>
                  <input
                    type="number"
                    step="0.001"
                    value={draftOffPeak}
                    onChange={e => setDraftOffPeak(e.target.value)}
                    className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                  />
                </div>
                <div>
                  <span className="text-xs text-slate-400">Currently Active Period:</span>
                  <div className="mt-1 grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setDraftPeriod('peak')}
                      className={`rounded-lg py-1.5 font-bold ${
                        draftPeriod === 'peak' ? 'bg-amber-500 text-slate-950' : inputBg
                      }`}
                    >
                      Peak / Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftPeriod('offpeak')}
                      className={`rounded-lg py-1.5 font-bold ${
                        draftPeriod === 'offpeak' ? 'bg-sky-500 text-white' : inputBg
                      }`}
                    >
                      Off-Peak / Night
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-xs font-semibold text-emerald-500">Standard / Regular Rate ({subUnit})</label>
                <input
                  type="number"
                  step="0.001"
                  value={draftSingle}
                  onChange={e => setDraftSingle(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3.5 py-2 text-sm font-bold ${inputBg}`}
                />
              </div>
            )}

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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => triggerScanSource('wattage', 'camera')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2.5 text-xs font-bold text-emerald-500 disabled:opacity-50"
              >
                <Camera className="h-4 w-4" /> Take Photo
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => triggerScanSource('wattage', 'gallery')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 py-2.5 text-xs font-bold text-sky-400 disabled:opacity-50"
              >
                <ImageIcon className="h-4 w-4" /> Pick Image
                {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
              </button>
            </div>

            {ocrFeedback && (
              <p className={`text-xs ${ocrFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {ocrFeedback.msg}
              </p>
            )}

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

      {/* MODAL: Touch-Friendly Draggable & Resizable Box */}
      {cropImageSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Crop className="h-4 w-4 text-emerald-500" />
                {ocrTarget === 'tariff' ? 'Drag Box Over Rate' : 'Drag Box Over Watts'}
              </h3>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => setCropImageSrc(null)}
              >
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div
              ref={stageRef}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative h-72 w-full select-none overflow-hidden rounded-xl border border-slate-700 bg-black touch-none"
            >
              <img
                src={cropImageSrc}
                alt="Drag box over numbers"
                draggable={false}
                className="h-full w-full object-contain pointer-events-none"
              />

              <div
                onPointerDown={e => handlePointerDown(e, 'move')}
                style={{
                  left: `${cropBox.x}%`,
                  top: `${cropBox.y}%`,
                  width: `${cropBox.w}%`,
                  height: `${cropBox.h}%`,
                }}
                className="absolute cursor-move border-2 border-emerald-400 bg-emerald-400/20 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] touch-none"
              >
                <button
                  type="button"
                  aria-label="Resize top-left"
                  onPointerDown={e => handlePointerDown(e, 'nw')}
                  className="absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full border-2 border-slate-950 bg-emerald-400 touch-none"
                />
                <button
                  type="button"
                  aria-label="Resize top-right"
                  onPointerDown={e => handlePointerDown(e, 'ne')}
                  className="absolute -right-2.5 -top-2.5 h-5 w-5 rounded-full border-2 border-slate-950 bg-emerald-400 touch-none"
                />
                <button
                  type="button"
                  aria-label="Resize bottom-left"
                  onPointerDown={e => handlePointerDown(e, 'sw')}
                  className="absolute -bottom-2.5 -left-2.5 h-5 w-5 rounded-full border-2 border-slate-950 bg-emerald-400 touch-none"
                />
                <button
                  type="button"
                  aria-label="Resize bottom-right"
                  onPointerDown={e => handlePointerDown(e, 'se')}
                  className="absolute -bottom-2.5 -right-2.5 h-5 w-5 rounded-full border-2 border-slate-950 bg-emerald-400 touch-none"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              Touch inside the green box to move it, or drag any corner circle to resize. Processed locally on your device.
            </p>

            {isScanning && (
              <p className="text-xs font-semibold text-emerald-500">{scanStatus}</p>
            )}
            {ocrFeedback && (
              <p className={`text-xs ${ocrFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {ocrFeedback.msg}
              </p>
            )}

            <button
              type="button"
              disabled={isScanning}
              onClick={runDraggableCropScan}
              className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {isScanning ? 'Scanning Selected Box...' : 'Scan Selected Box'}
            </button>
          </div>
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

      {/* MODAL: Premium Paywall (£2.49 One-Time) */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-6 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-500">
                <Crown className="h-3.5 w-3.5" /> PRO FEATURES
              </span>
              <button onClick={() => setShowPaywall(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <h3 className="text-xl font-extrabold">Scan Bills, Track Unlimited Devices & Compare Switches</h3>
            <p className="text-xs text-slate-400">
              Free accounts include up to 3 manual devices. Upgrade once to unlock scanning, unlimited devices, and tariff switch comparisons.
            </p>

            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Take Photo or Pick Image OCR Scanner</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Unlimited Saved Appliances</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Tariff Switch Cost Comparison per Device</li>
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
                This app operates strictly on-device. All appliance wattages, tariffs, switch comparisons, and settings are stored locally in your browser/device storage. When you use the Pro OCR scanner, optical text recognition runs locally on your own processor—no photos or personal bill details are ever uploaded to external servers. You may erase all stored data at any time via Settings.
              </p>
            ) : (
              <p className="text-slate-400">
                Cost calculations and tariff switch comparisons are mathematical estimates for personal budgeting only. Actual energy usage varies due to appliance thermostats, cycling, standing charges, and tariff changes. Always verify extracted OCR figures manually. Nothing excludes statutory consumer rights under UK or EU law.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}