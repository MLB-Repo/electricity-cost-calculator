import React, { useState, useEffect, useRef } from 'react';
import Tesseract from 'tesseract.js';
import {
  Zap, Plus, Camera, Image as ImageIcon, Trash2, Settings, Crown, Clock,
  Sun, Moon, Check, X, ShieldCheck, FileText, HelpCircle, ArrowLeftRight,
  Crop, RotateCw, ZoomIn, Search
} from 'lucide-react';

interface Appliance {
  id: string;
  name: string;
  wattage: number;
  hours: number;
  minutes: number;
}

interface AppliancePreset {
  name: string;
  category: string;
  watts: number;
}

interface AnalyticsEntry {
  event: string;
  ts: string;
  [key: string]: string | number | undefined;
}

type TariffStructure = 'dual' | 'single';
type ActivePeriod = 'peak' | 'offpeak' | 'single';
type CropBox = { x: number; y: number; w: number; h: number };
type DragMode = null | 'move' | 'nw' | 'ne' | 'sw' | 'se';

const ANALYTICS_STORAGE_KEY = 'wattbudget_analytics_events';

const DEFAULT_APPLIANCES: Appliance[] = [
  { id: '1', name: '2kW Fan Heater', wattage: 2000, hours: 2, minutes: 30 },
  { id: '2', name: 'Dehumidifier', wattage: 280, hours: 6, minutes: 0 },
];

const WATTAGE_PRESETS: AppliancePreset[] = [
  // Heating & Climate
  { name: 'Fan Heater (2kW)', category: 'Heating', watts: 2000 },
  { name: 'Oil-Filled Radiator', category: 'Heating', watts: 1500 },
  { name: 'Convector Heater', category: 'Heating', watts: 2000 },
  { name: 'Electric Blanket', category: 'Heating', watts: 100 },
  { name: 'Heated Towel Rail', category: 'Heating', watts: 150 },
  { name: 'Dehumidifier', category: 'Climate', watts: 280 },
  { name: 'Portable Air Conditioner', category: 'Climate', watts: 1100 },
  { name: 'Desk / Tower Fan', category: 'Climate', watts: 45 },
  { name: 'Air Purifier', category: 'Climate', watts: 40 },

  // Kitchen & Cooking
  { name: 'Electric Kettle', category: 'Kitchen', watts: 2400 },
  { name: 'Air Fryer', category: 'Kitchen', watts: 1500 },
  { name: 'Microwave Oven', category: 'Kitchen', watts: 900 },
  { name: 'Electric Oven (Fan)', category: 'Kitchen', watts: 2200 },
  { name: 'Induction Hob (Single Ring)', category: 'Kitchen', watts: 1800 },
  { name: 'Toaster (2-Slice)', category: 'Kitchen', watts: 850 },
  { name: 'Coffee / Espresso Machine', category: 'Kitchen', watts: 1350 },
  { name: 'Dishwasher (Heating Cycle)', category: 'Kitchen', watts: 1800 },
  { name: 'Fridge Freezer (Running)', category: 'Kitchen', watts: 120 },

  // Laundry & Cleaning
  { name: 'Washing Machine (Heating)', category: 'Laundry', watts: 2000 },
  { name: 'Heat Pump Tumble Dryer', category: 'Laundry', watts: 800 },
  { name: 'Vented / Condenser Dryer', category: 'Laundry', watts: 2500 },
  { name: 'Heated Clothes Airer', category: 'Laundry', watts: 220 },
  { name: 'Steam Iron', category: 'Laundry', watts: 2200 },
  { name: 'Corded Vacuum Cleaner', category: 'Cleaning', watts: 750 },

  // Computing & Entertainment
  { name: 'Standard Laptop Charger', category: 'Computing', watts: 65 },
  { name: 'Workstation Laptop Brick', category: 'Computing', watts: 130 },
  { name: 'Gaming Laptop Brick', category: 'Computing', watts: 230 },
  { name: 'Gaming Desktop PC (Load)', category: 'Computing', watts: 550 },
  { name: 'Computer Monitor (27")', category: 'Computing', watts: 35 },
  { name: 'Wi-Fi Router', category: 'Computing', watts: 12 },
  { name: 'OLED / LED TV (55")', category: 'Entertainment', watts: 110 },
  { name: 'Games Console (Active)', category: 'Entertainment', watts: 180 },

  // Personal Care & Home
  { name: 'Hair Dryer', category: 'Personal Care', watts: 1800 },
  { name: 'Hair Straighteners', category: 'Personal Care', watts: 150 },
  { name: 'Electric Shower (8.5kW)', category: 'Bathroom', watts: 8500 },
  { name: 'EV Granny Charger (3-Pin)', category: 'Transport', watts: 2300 },
  { name: 'Home EV Wallbox (7kW)', category: 'Transport', watts: 7000 },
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
  const [eventsLog, setEventsLog] = useState<AnalyticsEntry[]>(() => {
    try {
      const raw = localStorage.getItem(ANALYTICS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // UI & Modal States
  const [selectedId, setSelectedId] = useState<string>(appliances[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'calc' | 'settings'>('calc');
  const [showPaywall, setShowPaywall] = useState<boolean>(false);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showTariffModal, setShowTariffModal] = useState<boolean>(false);
  const [showWattHelp, setShowWattHelp] = useState<boolean>(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  // Add Appliance Form & Preset Search
  const [newName, setNewName] = useState('');
  const [newWattage, setNewWattage] = useState('');
  const [presetSearch, setPresetSearch] = useState('');

  // Tariff Modal Draft State (Manual Only)
  const [draftStructure, setDraftStructure] = useState<TariffStructure>(tariffStructure);
  const [draftPeak, setDraftPeak] = useState(peakRate.toString());
  const [draftOffPeak, setDraftOffPeak] = useState(offPeakRate.toString());
  const [draftSingle, setDraftSingle] = useState(singleRate.toString());
  const [draftPeriod, setDraftPeriod] = useState<ActivePeriod>(activePeriod);

  // Appliance Wattage Label Scanner State (Zoom + Rotate + Draggable Box)
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState<CropBox>({ x: 18, y: 28, w: 64, h: 32 });
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string>('');
  const [ocrFeedback, setOcrFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragOriginRef = useRef<{ clientX: number; clientY: number; box: CropBox } | null>(null);

  const trackEvent = (eventName: string, meta?: Record<string, string | number>) => {
    try {
      const entry: AnalyticsEntry = {
        event: eventName,
        ts: new Date().toISOString(),
        ...(meta ?? {}),
      };
      setEventsLog(prev => {
        const next = [...prev, entry].slice(-200);
        localStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });

      const webhookUrl = import.meta.env.VITE_ANALYTICS_WEBHOOK_URL;
      if (webhookUrl) {
        fetch(webhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        }).catch(() => {});
      }
    } catch {
      // Ignore storage/network errors so calculator UX is never blocked
    }
  };

  // Track initial app load once
  useEffect(() => {
    trackEvent('app_opened', { currency });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const filteredPresets = WATTAGE_PRESETS.filter(item => {
    const q = presetSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.watts.toString().includes(q)
    );
  });

  const calcHourlyAtRate = (watts: number, ratePence: number) => (watts / 1000) * (ratePence / 100);
  const calcSessionAtRate = (app: Appliance, ratePence: number) => {
    const totalHours = (app.hours || 0) + (app.minutes || 0) / 60;
    return calcHourlyAtRate(app.wattage, ratePence) * totalHours;
  };

  const updateApplianceTime = (id: string, field: 'hours' | 'minutes', val: string) => {
    const num = Math.max(0, Math.min(field === 'hours' ? 24 : 59, parseInt(val || '0', 10) || 0));
    setAppliances(prev => prev.map(a => (a.id === id ? { ...a, [field]: num } : a)));
  };

  const openPaywallModal = (source: string) => {
    trackEvent('paywall_opened', { source, price_gbp: 0.99 });
    setShowPaywall(true);
  };

  const handleOpenAddModal = () => {
    if (!isPremium && appliances.length >= 3) {
      openPaywallModal('device_limit_reached');
      return;
    }
    setNewName('');
    setNewWattage('');
    setPresetSearch('');
    setOcrFeedback(null);
    setShowAddModal(true);
  };

  const handleSelectPreset = (preset: AppliancePreset) => {
    if (!isPremium) {
      openPaywallModal('preset_library');
      return;
    }
    setNewWattage(preset.watts.toString());
    if (!newName.trim()) {
      setNewName(preset.name);
    }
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
    trackEvent('appliance_added', { watts: w });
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
    trackEvent('tariff_updated', { structure: draftStructure });
  };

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
    const minDim = 10;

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

  const buildLabelCanvas = (
    src: string,
    box: CropBox,
    deg: number,
    zoomLevel: number
  ): Promise<HTMLCanvasElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const rotCanvas = document.createElement('canvas');
        const sideways = deg === 90 || deg === 270;
        rotCanvas.width = sideways ? img.naturalHeight : img.naturalWidth;
        rotCanvas.height = sideways ? img.naturalWidth : img.naturalHeight;
        const rCtx = rotCanvas.getContext('2d');
        if (!rCtx) return reject(new Error('Canvas unsupported'));
        rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
        rCtx.rotate((deg * Math.PI) / 180);
        rCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

        const container = stageRef.current;
        const cw = container?.clientWidth || rotCanvas.width;
        const ch = container?.clientHeight || rotCanvas.height;

        const imgAspect = rotCanvas.width / Math.max(1, rotCanvas.height);
        const boxAspect = cw / Math.max(1, ch);

        let baseW = cw;
        let baseH = ch;
        if (imgAspect > boxAspect) {
          baseH = cw / imgAspect;
        } else {
          baseW = ch * imgAspect;
        }

        const drawW = baseW * zoomLevel;
        const drawH = baseH * zoomLevel;
        const offsetX = (cw - drawW) / 2;
        const offsetY = (ch - drawH) / 2;

        const selLeft = (box.x / 100) * cw;
        const selTop = (box.y / 100) * ch;
        const selRight = ((box.x + box.w) / 100) * cw;
        const selBottom = ((box.y + box.h) / 100) * ch;

        const clampedLeft = Math.max(offsetX, Math.min(offsetX + drawW, selLeft));
        const clampedTop = Math.max(offsetY, Math.min(offsetY + drawH, selTop));
        const clampedRight = Math.max(offsetX, Math.min(offsetX + drawW, selRight));
        const clampedBottom = Math.max(offsetY, Math.min(offsetY + drawH, selBottom));

        const sx = ((clampedLeft - offsetX) / Math.max(1, drawW)) * rotCanvas.width;
        const sy = ((clampedTop - offsetY) / Math.max(1, drawH)) * rotCanvas.height;
        const sw = Math.max(20, ((clampedRight - clampedLeft) / Math.max(1, drawW)) * rotCanvas.width);
        const sh = Math.max(20, ((clampedBottom - clampedTop) / Math.max(1, drawH)) * rotCanvas.height);

        const scale = Math.min(4, Math.max(1.5, 1600 / Math.max(1, sw)));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = Math.round(sw * scale);
        outCanvas.height = Math.round(sh * scale);

        const oCtx = outCanvas.getContext('2d');
        if (!oCtx) return reject(new Error('Canvas unsupported'));
        oCtx.filter = 'contrast(1.35) brightness(1.05)';
        oCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);
        resolve(outCanvas);
      };
      img.onerror = () => reject(new Error('Image load error'));
      img.src = src;
    });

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
        msg: `Read ${best}W (experimental scan). Verify against the sticker before saving.`,
      });
      return true;
    }

    setOcrFeedback({
      type: 'err',
      msg: 'Could not read wattage clearly—search the preset library or type the wattage manually.',
    });
    return false;
  };

  const triggerWattageScan = (source: 'camera' | 'gallery') => {
    if (!isPremium) {
      openPaywallModal(`ocr_${source}`);
      return;
    }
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
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result as string);
      setCropBox({ x: 18, y: 28, w: 64, h: 32 });
      setRotation(0);
      setZoom(1);
      setOcrFeedback(null);
    };
    reader.readAsDataURL(file);
  };

  const runWattageCropScan = async () => {
    if (!cropImageSrc) return;

    setIsScanning(true);
    setScanStatus('Enhancing label area locally...');

    try {
      const canvas = await buildLabelCanvas(cropImageSrc, cropBox, rotation, zoom);
      const result = await Tesseract.recognize(canvas, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            setScanStatus(`Reading label (${Math.round(m.progress * 100)}%)...`);
          }
        },
      });

      const matched = parseWattageFromOcr(result.data.text);
      if (matched) {
        setCropImageSrc(null);
        trackEvent('ocr_scan_success');
      }
    } catch {
      setOcrFeedback({
        type: 'err',
        msg: 'Local scan failed. Please enter the wattage manually.',
      });
    } finally {
      setIsScanning(false);
      setScanStatus('');
    }
  };

  const handlePurchasePremium = () => {
    setIsPremium(true);
    setShowPaywall(false);
    trackEvent('pro_test_unlocked', { price_gbp: 0.99, currency });
    alert(
      `Pro Test Mode Active (${sym}0.99 tier preview): Unlimited appliances, Searchable Wattage Library, Tariff Switch Comparison, and Beta Label Scan are unlocked for testing.`
    );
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
      setEventsLog([]);
      alert('All local data erased.');
    }
  };

  const proInterestCount = eventsLog.filter(
    e => e.event === 'paywall_opened' || e.event === 'pro_test_unlocked'
  ).length;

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
              <h1 className="text-lg font-bold leading-tight">WattBudget</h1>
              <p className="text-xs text-slate-400">100% On-Device Energy Tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isPremium ? (
              <button
                onClick={() => openPaywallModal('header_badge')}
                className="flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-500 border border-amber-500/30"
              >
                <Crown className="h-3.5 w-3.5" /> Pro {sym}0.99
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
                  Edit Tariff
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
                              openPaywallModal('tariff_switch');
                              return;
                            }
                            const nextState = !showSwitchCompare;
                            setShowSwitchCompare(nextState);
                            if (nextState) {
                              trackEvent('switch_compare_opened', { appliance: selectedApp.name });
                            }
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
                <div className="text-sm font-bold">Tester Preview: Pro Mode ({sym}0.99)</div>
                <div className="text-xs text-slate-400">
                  Toggle Free vs. {sym}0.99 Pro preview • {proInterestCount} Pro interest event(s) logged
                </div>
              </div>
              <button
                onClick={() => {
                  const next = !isPremium;
                  setIsPremium(next);
                  trackEvent(next ? 'pro_test_unlocked' : 'pro_test_disabled', { price_gbp: 0.99 });
                }}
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
                <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Privacy Policy (On-Device Storage)</span>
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

      {/* MODAL: Manual Tariff Editor (Peak / Off-Peak or Single Rate) */}
      {showTariffModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Electricity Tariff ({subUnit})</h3>
              <button onClick={() => setShowTariffModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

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

      {/* MODAL: Add Appliance (Searchable Pro Wattage Library + Manual + Experimental Scan) */}
      {showAddModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSaveAppliance} className={`max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Electronic Device</h3>
              <button type="button" onClick={() => setShowAddModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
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

            {/* PRO FEATURE: Searchable Common Appliance Wattage Library */}
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-amber-500">
                  <Crown className="h-3.5 w-3.5" /> Common Appliance Library ({WATTAGE_PRESETS.length})
                </span>
                {!isPremium && (
                  <button
                    type="button"
                    onClick={() => openPaywallModal('preset_badge')}
                    className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                  >
                    Unlock PRO
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder={isPremium ? 'Search kettle, heater, TV, 2000...' : 'Upgrade to Pro to search & select presets'}
                  value={presetSearch}
                  onFocus={() => { if (!isPremium) openPaywallModal('preset_search'); }}
                  onChange={e => {
                    if (!isPremium) {
                      openPaywallModal('preset_search');
                      return;
                    }
                    setPresetSearch(e.target.value);
                  }}
                  className={`w-full rounded-lg border py-1.5 pl-8 pr-7 text-xs focus:border-amber-500 focus:outline-none ${inputBg}`}
                />
                {presetSearch && (
                  <button
                    type="button"
                    onClick={() => setPresetSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                {filteredPresets.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-slate-400">
                    No matching preset—type the wattage manually above.
                  </p>
                ) : (
                  filteredPresets.map(preset => (
                    <button
                      key={`${preset.category}-${preset.name}`}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                        isPremium
                          ? `${inputBg} hover:border-emerald-500`
                          : `${inputBg} opacity-75`
                      }`}
                    >
                      <div>
                        <div className="font-semibold leading-tight">{preset.name}</div>
                        <div className="text-[10px] text-slate-400">{preset.category}</div>
                      </div>
                      <span className="flex items-center gap-1 font-extrabold text-emerald-500">
                        {preset.watts}W
                        {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Experimental Label Scanner */}
            <div className="border-t border-slate-500/15 pt-3 space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-400">
                Experimental Label Scan (Beta — always verify result):
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => triggerWattageScan('camera')}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2 text-xs font-bold text-emerald-500 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" /> Take Photo
                  {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
                </button>
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => triggerWattageScan('gallery')}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 py-2 text-xs font-bold text-sky-400 disabled:opacity-50"
                >
                  <ImageIcon className="h-4 w-4" /> Pick Image
                  {!isPremium && <Crown className="h-3 w-3 text-amber-500" />}
                </button>
              </div>
            </div>

            {ocrFeedback && (
              <p className={`text-xs ${ocrFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {ocrFeedback.msg}
              </p>
            )}

            <button type="submit" className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white">
              Save Device
            </button>
          </form>
        </div>
      )}

      {/* MODAL: Zoom + Rotate + Draggable Box for Experimental Label Scan */}
      {cropImageSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Crop className="h-4 w-4 text-emerald-500" /> Frame the W / kW Rating (Beta)
              </h3>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => setCropImageSrc(null)}
              >
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={isScanning}
                onClick={() => setRotation(r => (r + 90) % 360)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${inputBg}`}
              >
                <RotateCw className="h-3.5 w-3.5 text-emerald-500" /> Rotate 90°
              </button>

              <div className="flex flex-1 items-center gap-2">
                <ZoomIn className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  disabled={isScanning}
                  onChange={e => setZoom(parseFloat(e.target.value))}
                  className="w-full accent-emerald-500"
                />
                <span className="w-8 text-right text-[11px] font-bold">{zoom.toFixed(1)}x</span>
              </div>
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
                alt="Appliance sticker preview"
                draggable={false}
                style={{
                  transform: `rotate(${rotation}deg) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
                className="h-full w-full object-contain pointer-events-none transition-transform duration-75"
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
              Experimental local OCR: rotate upright, zoom in, and drag the green box around the W or kW value.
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
              onClick={runWattageCropScan}
              className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-bold text-white disabled:opacity-50"
            >
              {isScanning ? 'Scanning Label...' : 'Scan Selected Box'}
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

      {/* MODAL: Premium Paywall (£0.99 One-Time) */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className={`w-full max-w-sm rounded-2xl border p-6 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-500">
                <Crown className="h-3.5 w-3.5" /> PRO FEATURES
              </span>
              <button onClick={() => setShowPaywall(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <h3 className="text-xl font-extrabold">Searchable Wattage Library, Unlimited Devices & Tariff Switches</h3>
            <p className="text-xs text-slate-400">
              Free accounts include up to 3 manual devices. Upgrade once for {sym}0.99 to unlock the searchable appliance library, unlimited devices, and tariff switch comparisons.
            </p>

            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Searchable Common Appliance Wattage Library</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Unlimited Saved Appliances</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Tariff Switch Cost Comparison per Device</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> Experimental On-Device Label Scan (Beta)</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500" /> 100% Private Local Storage</li>
            </ul>

            <button
              onClick={handlePurchasePremium}
              className="w-full rounded-xl bg-amber-500 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-400"
            >
              Test Pro Unlock — {sym}0.99 One-Time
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
                This app operates strictly on-device. All appliance wattages, tariffs, switch comparisons, and settings are stored locally in your browser/device storage. No photos or personal data are uploaded to external servers. You may erase all stored data at any time via Settings.
              </p>
            ) : (
              <p className="text-slate-400">
                Cost calculations and tariff switch comparisons are mathematical estimates for personal budgeting only. Actual energy usage varies due to appliance thermostats, cycling, standing charges, and tariff changes. Always verify values manually. Nothing excludes statutory consumer rights under UK or EU law.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}