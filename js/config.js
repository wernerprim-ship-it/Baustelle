'use strict';

// =========================================================================
// KONFIGURATION, KONSTANTEN & GLOBALER ANWENDUNGSZUSTAND
// =========================================================================
const STORAGE_KEY_REPORTS = 'handwerk_leistungsnachweise_v2'; 
const STORAGE_KEY_DRAFT = 'handwerk_aktueller_entwurf_v2'; 
const STORAGE_KEY_PREFS = 'handwerk_ui_prefs_v2'; 
const STORAGE_KEY_HISTORY_TERMS = 'handwerk_autocomplete_v2'; 
const STORAGE_KEY_MASTERDATA = 'handwerk_stammdaten_v1'; 
const STORAGE_KEY_LAST_BACKUP = 'handwerk_letztes_backup_v1'; 

const DEFAULT_TASKS = [ 
'Anfahrt / Abfahrt', 
'Aufmaß & Beratung', 
'Montage', 
'Demontage', 
'Reparatur & Instandsetzung', 
'Wartung & Prüfung' 
]; 

const DEFAULT_MATERIALS = [ 
'Beschläge / Scharniere', 
'Dübel & Schrauben', 
'Silikon / Dichtstoff', 
'Kleinmaterial', 
'Montageschaum / PU-Schaum', 
'Holzleim / Klebstoff', 
'Schleifmittel & Verbrauchsmaterial' 
]; 

const PHOTO_TAGS = [ 
{ value: '', label: 'Ohne Tag', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' }, 
{ value: 'Vorher', label: 'Zustand: Vorher', badgeClass: 'bg-amber-100 text-amber-800 border-amber-300' }, 
{ value: 'Nachher', label: 'Zustand: Nachher', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300' }, 
{ value: 'Mangel', label: 'Mangel', badgeClass: 'bg-rose-100 text-rose-800 border-rose-300' }, 
{ value: 'Analyse', label: 'Analyse, Kontrolle', badgeClass: 'bg-rose-100 text-rose-800 border-rose-300' }, 

{ value: 'Material', label: 'Material', badgeClass: 'bg-blue-100 text-blue-800 border-blue-300' } 
]; 

let uiPrefs = { 
viewMode: window.innerWidth >= 1024 ? 'table' : 'cards', 
roundTo15: false, 
showPrices: false, 
wordTimeMode: 'full', 
headerCollapsed: false, 
quickChipsCollapsed: window.innerWidth < 640, 
signaturesCollapsed: false, 
photosCollapsed: false, 
photoStamp: true, 
photoGps: false 
}; 
const collapsedPositionIds = new Set(); 
const expandedExtrasPositionIds = new Set(); 

const DEFAULT_COMPANY_DATA = { 
name: 'Schreinerei Edwin Felten', 
street: 'Auf der Redoute 8', 
city: 'D - 54296 Trier-Kernscheid', 
phone: '+49(0)651-16770', 
mobile: '+49(0)171-6998550', 
email: 'Schreinerei-Felten@t-online.de', 
extra: 'USTD-ID-Nr. DE 309493189', 
logoDataUrl: '' 
}; 


const DEFAULT_CARPENTRY_SVG =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <rect width="120" height="120" rx="16" fill="#1e293b"/>
  <path d="M32 28h56v14H48v16h32v14H48v24H32V28z" fill="#f59e0b"/>
  <rect x="64" y="76" width="24" height="14" rx="2" fill="#e2e8f0"/>
</svg>`);

 

const QUALIFICATION_LEVELS = [ 
{ key: 'meister', label: 'Meister', shortLabel: 'Meister', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' }, 
{ key: 'geselle', label: 'Geselle', shortLabel: 'Geselle', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' }, 
{ key: 'azubi1', label: 'Azubi 1L', shortLabel: 'Azubi 1L', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' }, 
{ key: 'azubi2', label: 'Azubi 2L', shortLabel: 'Azubi 2L', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' }, 
{ key: 'azubi3', label: 'Azubi 3L', shortLabel: 'Azubi 3L', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' }, 
{ key: 'azubi', label: 'Auszubildender', shortLabel: 'Azubi', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' }, 
{ key: 'pauschale', label: 'Pauschale', shortLabel: 'Pauschale', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' } 
]; 

const DEFAULT_BILLING_DATA = { 
hourlyRate: 60.00, 
rates: { 
meister: 60.00, 
geselle: 50.00, 
azubi1: 30.00, 
azubi2: 35.00, 
azubi3: 40.00, 
azubi: 42.00, 
pauschale: 25.00 
}, 
vatRate: 19, 
travelFlat: 25.00, 
kmRate: 0.50 
}; 

function getQualificationMeta(qualKey) { 
return QUALIFICATION_LEVELS.find((q) => q.key === qualKey) || QUALIFICATION_LEVELS[1]; 
} 

function getQualificationRate(qualKey, report = currentReport) { 
const defBill = masterData.billing || DEFAULT_BILLING_DATA; 
const rates = defBill.rates || DEFAULT_BILLING_DATA.rates; 
const key = (['meister', 'geselle', 'azubi1', 'azubi2', 'azubi3', 'azubi', 'pauschale'].includes(qualKey)) ? qualKey : 'geselle'; 
const fallbackGeselle = Number(rates.geselle ?? defBill.hourlyRate ?? 50); 

if (key === 'pauschale') { 
if (rates.pauschale !== undefined && rates.pauschale !== '' && !isNaN(Number(rates.pauschale))) { 
return Number(rates.pauschale); 
} 
return Number(DEFAULT_BILLING_DATA.rates.pauschale ?? 25); 
} 

if (key === 'geselle') { 
const customRate = report?.billing?.hourlyRate; 
if (customRate !== undefined && customRate !== '' && !isNaN(Number(customRate)) && Number(customRate) !== fallbackGeselle) { 
return Number(customRate); 
} 
} 

if (rates[key] !== undefined && rates[key] !== '' && !isNaN(Number(rates[key]))) { 
return Number(rates[key]); 
} 
return fallbackGeselle; 
} 

let masterData = { 
company: { ...DEFAULT_COMPANY_DATA }, 
billing: { ...DEFAULT_BILLING_DATA }, 
customers: [], 
projects: [], 
numbering: { 
prefix: `${new Date().getFullYear()}-`, 
nextNumber: 1, 
padLength: 3 
} 
}; 

let savedTerms = { 
kunden: [], 
projekte: [], 
taetigkeiten: [...DEFAULT_TASKS], 
materialien:  [...DEFAULT_MATERIALS] 
}; 

let activePositionIndex = 0; 
let activeHistoryFilter = 'all';

let currentReport = null; 
let savedReports  = []; 

const elKunde   = document.getElementById('input-kunde'); 
const elAdresse = document.getElementById('input-adresse'); 
const elProjekt = document.getElementById('input-projekt'); 
const elDatum   = document.getElementById('input-datum'); 

const elDisplayGermanDate = document.getElementById('display-german-date'); 
const elPrintDateDisplay  = document.getElementById('print-date-display'); 
const elPrintIdDisplay    = document.getElementById('print-id-display'); 
const elHeaderDocIdBadge  = document.getElementById('header-doc-id-badge'); 

const elViewTableWrapper = document.getElementById('view-table-wrapper'); 
const elViewCardsWrapper = document.getElementById('view-cards-wrapper'); 
const elTableBody        = document.getElementById('positions-table-body'); 

// --- Fehlende Standard-Konstanten (Bugfix) ---
const DEFAULT_UI_PREFS = typeof uiPrefs !== 'undefined' ? { ...uiPrefs } : {};

const DEFAULT_QUALIFICATION_RATES = (typeof DEFAULT_BILLING_DATA !== 'undefined' && DEFAULT_BILLING_DATA.rates)
  ? { ...DEFAULT_BILLING_DATA.rates }
  : { meister: 60, geselle: 50, azubi: 42, pauschale: 25 };

const DEFAULT_MASTER_DATA = {
  company: typeof DEFAULT_COMPANY_DATA !== 'undefined' ? { ...DEFAULT_COMPANY_DATA } : {},
  billing: {
    ...(typeof DEFAULT_BILLING_DATA !== 'undefined' ? DEFAULT_BILLING_DATA : {}),
    rates: { ...DEFAULT_QUALIFICATION_RATES }
  },
  customers: [],
  projects: [],
  numbering: {
    prefix: `${new Date().getFullYear()}-`,
    nextNumber: 1,
    padLength: 3
  }
};

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
window.firebaseConfig = {
  apiKey: "AIzaSyAbHvHz17xkJJanhvsom-zyw4H2lg918ys",
  authDomain: "nachweis-5e6ac.firebaseapp.com",
  projectId: "nachweis-5e6ac",
  storageBucket: "nachweis-5e6ac.firebasestorage.app",
  messagingSenderId: "703975851475",
  appId: "1:703975851475:web:165bc09a96a2c29a7d9b26",
  measurementId: "G-LW6J3LLCZB"
};
 // In config.js
const COMPANY_LOGO = "assets/logo.png"; // oder "assets/logo.png"
