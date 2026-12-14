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
{ value: 'Analyse', label: 'Analyse, Kontrolle', badgeClass: 'bg-purple-100 text-purple-800 border-purple-300' }, 
{ value: 'Material', label: 'Material', badgeClass: 'bg-blue-100 text-blue-800 border-blue-300' } 
]; 

const isDesktopViewport = typeof window !== 'undefined' && window.innerWidth >= 1024;
const isSmallMobileViewport = typeof window !== 'undefined' && window.innerWidth < 640;

let uiPrefs = { 
viewMode: isDesktopViewport ? 'table' : 'cards', 
roundTo15: false, 
showPrices: false, 
wordTimeMode: 'full', 
headerCollapsed: false, 
quickChipsCollapsed: isSmallMobileViewport, 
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

const DEFAULT_CARPENTRY_SVG = ` 
<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"> 
<rect x="3" y="3" width="58" height="58" rx="12" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2.5"/> 
<!-- Schreinerwinkel & Holz-Maserkontur --> 
<path d="M18 46V18H46V25H25V46H18Z" fill="#1d4ed8"/> 
<path d="M31 31L46 46M38 31L46 39M31 38L39 46" stroke="#b45309" stroke-width="2.6" stroke-linecap="round"/> 
</svg> 
`; 

const QUALIFICATION_LEVELS = [ 
{ key: 'meister', label: 'Meister', shortLabel: 'Meister', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' }, 
{ key: 'geselle', label: 'Geselle', shortLabel: 'Geselle', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' }, 
{ key: 'azubi', label: 'Auszubildender', shortLabel: 'Azubi', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' }, 
{ key: 'pauschale', label: 'Pauschale', shortLabel: 'Pauschale', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' } 
]; 

const DEFAULT_BILLING_DATA = { 
hourlyRate: 50.00, 
rates: { 
meister: 60.00, 
geselle: 50.00, 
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
const masterRates = defBill.rates || DEFAULT_BILLING_DATA.rates; 
const reportRates = (report?.billing?.rates && typeof report.billing.rates === 'object') ? report.billing.rates : null;
const key = (qualKey === 'meister' || qualKey === 'geselle' || qualKey === 'azubi' || qualKey === 'pauschale') ? qualKey : 'geselle'; 
const fallbackGeselle = Number(masterRates.geselle ?? defBill.hourlyRate ?? DEFAULT_BILLING_DATA.rates.geselle); 

// 1. Belegspezifischer Satz für diese Qualifikation hat Vorrang
if (reportRates && reportRates[key] !== undefined && reportRates[key] !== '' && !isNaN(Number(reportRates[key]))) {
return Number(reportRates[key]);
}

if (key === 'pauschale') { 
if (masterRates.pauschale !== undefined && masterRates.pauschale !== '' && !isNaN(Number(masterRates.pauschale))) { 
return Number(masterRates.pauschale); 
} 
return Number(DEFAULT_BILLING_DATA.rates.pauschale ?? 25); 
} 

// 2. Kundenspezifischer Stundensatz (report.billing.hourlyRate) greift für Geselle
if (key === 'geselle') { 
const customRate = report?.billing?.hourlyRate; 
if (customRate !== undefined && customRate !== '' && !isNaN(Number(customRate))) { 
return Number(customRate); 
} 
} 

// 3. Stammdaten-Satz der Qualifikation
if (masterRates[key] !== undefined && masterRates[key] !== '' && !isNaN(Number(masterRates[key]))) { 
return Number(masterRates[key]); 
} 
return fallbackGeselle; 
} 

let masterData = { 
company: { ...DEFAULT_COMPANY_DATA }, 
billing: { 
...DEFAULT_BILLING_DATA,
rates: { ...DEFAULT_BILLING_DATA.rates }
}, 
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
materialien: [...DEFAULT_MATERIALS] 
}; 

let activePositionIndex = 0; 


let currentReport = null; 
let savedReports = []; 

const elKunde = document.getElementById('input-kunde'); 
const elAdresse = document.getElementById('input-adresse'); 
const elProjekt = document.getElementById('input-projekt'); 
const elDatum = document.getElementById('input-datum'); 
const elDisplayGermanDate = document.getElementById('display-german-date'); 
const elPrintDateDisplay = document.getElementById('print-date-display'); 
const elPrintIdDisplay = document.getElementById('print-id-display'); 
const elHeaderDocIdBadge = document.getElementById('header-doc-id-badge'); 

const elViewTableWrapper = document.getElementById('view-table-wrapper'); 
const elViewCardsWrapper = document.getElementById('view-cards-wrapper'); 
const elTableBody = document.getElementById('positions-table-body'); 
