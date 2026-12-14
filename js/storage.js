'use strict';

// =========================================================================
// LOKALE DATENHALTUNG (INDEXEDDB, LOCALSTORAGE, ENTWURF & JSON-BACKUP)
// =========================================================================
const idbStore = {
 dbName: 'Leistungsnachweis_DB',
 storeName: 'appData',
 _dbPromise: null,

 _open() {
 if (this._dbPromise) return this._dbPromise;
 this._dbPromise = new Promise((resolve, reject) => {
 const req = indexedDB.open(this.dbName, 1);
 req.onupgradeneeded = (e) => {
 const db = e.target.result;
 if (!db.objectStoreNames.contains(this.storeName)) {
 db.createObjectStore(this.storeName);
 }
 };
 req.onsuccess = () => resolve(req.result);
 req.onerror = () => {
 this._dbPromise = null;
 reject(req.error);
 };
 });
 return this._dbPromise;
 },

 async set(key, value) {
 const db = await this._open();
 return new Promise((resolve, reject) => {
 const tx = db.transaction(this.storeName, 'readwrite');
 tx.objectStore(this.storeName).put(value, key);
 tx.oncomplete = () => resolve(true);
 tx.onerror = () => reject(tx.error);
 });
 },

 async get(key) {
 const db = await this._open();
 return new Promise((resolve, reject) => {
 const tx = db.transaction(this.storeName, 'readonly');
 const req = tx.objectStore(this.storeName).get(key);
 req.onsuccess = () => resolve(req.result ?? null);
 req.onerror = () => reject(req.error);
 });
 }
};

function mergeMasterDataFromRaw(parsed) {
 const raw = (parsed && typeof parsed === 'object') ? parsed : {};
 return {
 company: {
 ...DEFAULT_COMPANY_DATA,
 ...(raw.company || {})
 },
 billing: {
 ...DEFAULT_BILLING_DATA,
 ...(raw.billing || {}),
 rates: {
 ...DEFAULT_BILLING_DATA.rates,
 ...(raw.billing?.rates || (raw.billing?.hourlyRate !== undefined ? { geselle: Number(raw.billing.hourlyRate) } : {}))
 }
 },
 customers: Array.isArray(raw.customers) ? raw.customers : [],
 projects: Array.isArray(raw.projects) ? raw.projects : [],
 numbering: {
 prefix: raw.numbering?.prefix ?? `${new Date().getFullYear()}-`,
 nextNumber: Math.max(1, parseInt(raw.numbering?.nextNumber, 10) || 1),
 padLength: Math.max(1, parseInt(raw.numbering?.padLength, 10) || 3)
 }
 };
}

async function loadAllStorage() {
 try {
 const rawPrefs = localStorage.getItem(STORAGE_KEY_PREFS);
 if (rawPrefs) uiPrefs = { ...uiPrefs, ...JSON.parse(rawPrefs) };
 } catch (e) {}
 if (window.innerWidth < 1024) {
 uiPrefs.viewMode = 'cards';
 }

 try {
 const rawMd = localStorage.getItem(STORAGE_KEY_MASTERDATA);
 if (rawMd) {
 masterData = mergeMasterDataFromRaw(JSON.parse(rawMd));
 }
 } catch (e) {}

 try {
 const rawTerms = localStorage.getItem(STORAGE_KEY_HISTORY_TERMS);
 if (rawTerms) {
 const parsed = JSON.parse(rawTerms);
 savedTerms = {
 kunden: Array.isArray(parsed.kunden) ? parsed.kunden : [],
 projekte: Array.isArray(parsed.projekte) ? parsed.projekte : [],
 taetigkeiten: Array.isArray(parsed.taetigkeiten) ? parsed.taetigkeiten : [...DEFAULT_TASKS],
 materialien: Array.isArray(parsed.materialien) ? parsed.materialien : [...DEFAULT_MATERIALS]
 };
 }
 } catch (e) {}

 try {
 let storedReports = await idbStore.get(STORAGE_KEY_REPORTS);
 if (!storedReports) {
 const legacyReports = localStorage.getItem(STORAGE_KEY_REPORTS);
 if (legacyReports) {
 storedReports = JSON.parse(legacyReports);
 await idbStore.set(STORAGE_KEY_REPORTS, storedReports);
 localStorage.removeItem(STORAGE_KEY_REPORTS);
 }
 }
 if (Array.isArray(storedReports)) {
 savedReports = storedReports.map((r) => normalizeReport(r));
 }
 } catch (e) {
 console.error('Fehler beim Laden des Archivs aus IndexedDB:', e);
 }

 try {
 let storedDraft = await idbStore.get(STORAGE_KEY_DRAFT);
 if (!storedDraft) {
 const legacyDraft = localStorage.getItem(STORAGE_KEY_DRAFT);
 if (legacyDraft) {
 storedDraft = JSON.parse(legacyDraft);
 await idbStore.set(STORAGE_KEY_DRAFT, storedDraft);
 localStorage.removeItem(STORAGE_KEY_DRAFT);
 }
 }
 if (storedDraft && Array.isArray(storedDraft.positionen)) {
 currentReport = normalizeReport(storedDraft);
 }
 } catch (e) {
 console.error('Fehler beim Laden des Entwurfs aus IndexedDB:', e);
 }

 if (!currentReport) {
 currentReport = createEmptyReport(true);
 await saveDraft();
 }
}

function savePrefs() { 
try { localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(uiPrefs)); } catch (e) { console.warn('Einstellungen konnten nicht im localStorage gespeichert werden:', e); } 
} 

function saveMasterData(skipCloud = false) { 
masterData.updatedAt = new Date().toISOString(); 
try { 
localStorage.setItem(STORAGE_KEY_MASTERDATA, JSON.stringify(masterData)); 
updateStorageQuotaUI(); 
} catch (e) { 
showToast('Stammdaten konnten nicht gespeichert werden – Browser-Speicher voll!', 'error'); 
} 
renderDatalists(); 
if (!skipCloud && window.StundenzettelCloud?.pushMasterData) { 
window.StundenzettelCloud.pushMasterData(masterData, savedTerms); 
} 
} 

let activeHistoryFilter = 'all'; 

function canonicalJson(val) {
 if (val === null || typeof val !== 'object') {
 return JSON.stringify(val);
 }
 if (Array.isArray(val)) {
 return '[' + val.map((item) => canonicalJson(item)).join(',') + ']';
 }
 const keys = Object.keys(val).sort();
 return '{' + keys
 .filter((k) => val[k] !== undefined)
 .map((k) => JSON.stringify(k) + ':' + canonicalJson(val[k]))
 .join(',') + '}';
}

function isReportDirtyComparedToSaved(report) { 
const saved = savedReports.find((r) => r.id === report.id); 
if (!saved) return false; 
const stripMeta = (obj) => { 
const copy = JSON.parse(JSON.stringify(obj)); 
delete copy.updatedAt; 
return canonicalJson(copy); 
}; 
return stripMeta(report) !== stripMeta(saved); 
} 

let draftSaveQueue = Promise.resolve(true);
let hasPendingDraftWrite = false;
let lastQuotaCheckTs = 0;

function saveDraft() {
 hasPendingDraftWrite = true;
 currentReport.updatedAt = new Date().toISOString();
 if (Array.isArray(currentReport.fotos) && currentReport.fotos.length > 0) {
 currentReport.cloudPhotoCount = currentReport.fotos.filter((p) => p && p.cloudSynced).length;
 } else if (!currentReport.cloudPhotoCount) {
 currentReport.cloudPhotoCount = 0;
 }
 const snapshotToPersist = JSON.parse(JSON.stringify(currentReport));
 draftSaveQueue = draftSaveQueue.then(async () => {
 try {
 await idbStore.set(STORAGE_KEY_DRAFT, snapshotToPersist);
 hasPendingDraftWrite = false;
 const now = Date.now();
 if (now - lastQuotaCheckTs > 3000) {
 lastQuotaCheckTs = now;
 updateStorageQuotaUI();
 }
 updateArchiveBadge();
 return true;
 } catch (e) {
 hasPendingDraftWrite = false;
 showToast('Fehler beim lokalen Speichern in IndexedDB.', 'error');
 return false;
 }
 });
 return draftSaveQueue;
}

window.addEventListener('beforeunload', (e) => {
 if (hasPendingDraftWrite) {
 e.preventDefault();
 e.returnValue = '';
 }
}); 


function renderBillingSettingsForm() { 
const b = masterData.billing || DEFAULT_BILLING_DATA; 
const rates = b.rates || DEFAULT_BILLING_DATA.rates; 
document.getElementById('bill-rate-meister').value = rates.meister ?? 60; 
document.getElementById('bill-rate-geselle').value = rates.geselle ?? b.hourlyRate ?? 50; 
document.getElementById('bill-rate-azubi').value = rates.azubi ?? 40; 
document.getElementById('bill-rate-pauschale').value = rates.pauschale ?? 25; 
document.getElementById('bill-vat-rate').value = String(b.vatRate ?? 19); 
document.getElementById('bill-travel-flat').value = b.travelFlat ?? 25; 
document.getElementById('bill-km-rate').value = b.kmRate ?? 0.50; 
} 

function renderMasterDataUI() { 
document.getElementById('md-count-customers').textContent = masterData.customers.length; 
document.getElementById('md-count-projects').textContent = masterData.projects.length; 
renderCustomerMasterList(document.getElementById('md-cust-search').value); 
renderProjectMasterList(document.getElementById('md-proj-search').value); 
renderCompanyForm(); 
renderBillingSettingsForm(); 
renderNumberingSettings(); 
renderBackupStats(); 
refreshIcons(); 
requestAnimationFrame(() => autoResizeAllFields(document.getElementById('masterdata-drawer'))); 
} 

async function updateStorageQuotaUI() {
 let usedMB = 0;
 let quotaMB = 500;
 let percent = 0;

 if (navigator.storage && navigator.storage.estimate) {
 try {
 const est = await navigator.storage.estimate();
 usedMB = (est.usage || 0) / (1024 * 1024);
 quotaMB = Math.max(50, (est.quota || 500 * 1024 * 1024) / (1024 * 1024));
 percent = Math.min(100, Math.round((usedMB / quotaMB) * 100));
 } catch (e) {}
 }

 const labelEl = document.getElementById('storage-quota-label');
 const barEl = document.getElementById('storage-quota-bar');
 const warnBoxEl = document.getElementById('storage-quota-warning');
 const warnDotEl = document.getElementById('storage-header-warn-dot');
 const mobMoreDot = document.getElementById('mobile-more-warn-dot');
 const mobMenuPill = document.getElementById('mobile-menu-warn-pill');

 if (labelEl) {
 labelEl.textContent = `${usedMB.toFixed(2).replace('.', ',')} MB / ${Math.round(quotaMB)} MB (${percent} %)`;
 }
 if (barEl) {
 barEl.style.width = `${Math.max(percent, usedMB > 0 ? 2 : 0)}%`;
 barEl.className = percent >= 85
 ? 'h-full rounded-full bg-rose-500 transition-all duration-300'
 : percent >= 70
 ? 'h-full rounded-full bg-amber-500 transition-all duration-300'
 : 'h-full rounded-full bg-emerald-500 transition-all duration-300';
 }
 if (warnBoxEl) {
 warnBoxEl.classList.toggle('hidden', percent < 80);
 }
 if (warnDotEl) {
 warnDotEl.classList.toggle('hidden', percent < 80);
 }
 if (mobMoreDot) {
 mobMoreDot.classList.toggle('hidden', percent < 80);
 }
 if (mobMenuPill) {
 mobMenuPill.classList.toggle('hidden', percent < 80);
 mobMenuPill.textContent = `${percent}%`;
 }

 // Geschätzter Cloud-Foto-Speicher (1 GiB = 1.024 MB im kostenlosen Spark-Tarif)
 let cloudPhotoBytes = 0;
 savedReports.forEach((rep) => {
  if (Array.isArray(rep.fotos)) {
   rep.fotos.forEach((f) => {
    if (f?.cloudSynced && typeof f.dataUrl === 'string') {
     cloudPhotoBytes += f.dataUrl.length;
    }
   });
  }
 });
 const cloudMB = cloudPhotoBytes / (1024 * 1024);
 const cloudPercent = Math.min(100, Math.round((cloudMB / 1024) * 100));
 if (labelEl) {
  labelEl.textContent += ` • Cloud-Fotos: ${cloudMB.toFixed(1).replace('.', ',')} MB / 1.024 MB (${cloudPercent} %)`;
 }
}

function renderBackupStats() { 
document.getElementById('backup-stats-text').textContent = 
`${masterData.customers.length} Kunden • ${masterData.projects.length} Projekte • ${savedReports.length} Nachweise`; 
const lastIso = localStorage.getItem(STORAGE_KEY_LAST_BACKUP); 
document.getElementById('backup-last-date').textContent = formatDateTimeGerman(lastIso); 
updateStorageQuotaUI(); 
} 

function triggerJsonDownload(payloadObj, filenamePrefix) { 
const jsonStr = JSON.stringify(payloadObj, null, 2); 
const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' }); 
const url = URL.createObjectURL(blob); 
const filename = `${filenamePrefix}_${getTodayISO()}.json`; 

const a = document.createElement('a'); 
a.href = url; 
a.download = filename; 
document.body.appendChild(a); 
a.click(); 
document.body.removeChild(a); 
setTimeout(() => URL.revokeObjectURL(url), 1000); 

const nowIso = new Date().toISOString(); 
try { localStorage.setItem(STORAGE_KEY_LAST_BACKUP, nowIso); } catch (e) {} 
renderBackupStats(); 
showToast(`Sicherung „${filename}“ heruntergeladen.`, 'success'); 
} 

function exportMasterDataBackup() { 
const payload = { 
app: 'Leistungsnachweis_Stundenzettel_Pro', 
backupType: 'masterdata_only', 
version: 1, 
exportedAt: new Date().toISOString(), 
masterData, 
savedTerms 
}; 
triggerJsonDownload(payload, 'Stammdaten_Sicherung'); 
} 

async function exportFullBackup() { 
let reportsToExport = savedReports;
try {
 const freshFromIdb = await idbStore.get(STORAGE_KEY_REPORTS);
 if (Array.isArray(freshFromIdb) && freshFromIdb.length > 0) {
 reportsToExport = freshFromIdb.map((r) => {
 const localMatch = savedReports.find((lr) => lr.id === r.id);
 const idbFotos = Array.isArray(r.fotos) ? r.fotos : [];
 const memFotos = Array.isArray(localMatch?.fotos) ? localMatch.fotos : [];
 const bestFotos = idbFotos.length >= memFotos.length ? idbFotos : memFotos;
 const syncedCount = bestFotos.filter((p) => p && p.cloudSynced).length;
 return {
 ...r,
 fotos: bestFotos,
 cloudPhotoCount: bestFotos.length > 0 ? syncedCount : Number(r.cloudPhotoCount || 0)
 };
 });
 }
} catch (e) {}
const payload = { 
app: 'Leistungsnachweis_Stundenzettel_Pro', 
backupType: 'full_backup', 
version: 1, 
exportedAt: new Date().toISOString(), 
masterData, 
savedTerms, 
savedReports: reportsToExport, 
uiPrefs 
}; 
triggerJsonDownload(payload, 'Komplettsicherung_Stundenzettel'); 
} 

async function handleBackupFileImport(file) { 
if (!file) return; 
const modeEl = document.querySelector('input[name="backup-import-mode"]:checked'); 
const mode = modeEl ? modeEl.value : 'merge'; 

try { 
const text = await file.text(); 
const data = JSON.parse(text); 

if (!data || typeof data !== 'object' || (!data.masterData && !data.savedReports)) { 
showToast('Ungültige Sicherungsdatei. Bitte eine gültige JSON-Sicherung wählen.', 'error'); 
return; 
} 

if (mode === 'replace') { 
const ok = await showConfirmDialog({ 
title: 'Lokale Daten komplett ersetzen?', 
message: 'Alle aktuell im Browser gespeicherten Stammdaten (und ggf. Nachweise aus der Sicherung) überschreiben den bisherigen Stand.', 
confirmText: 'Ja, ersetzen', 
confirmColor: 'rose' 
}); 
if (!ok) return; 

if (data.masterData) { 
masterData = mergeMasterDataFromRaw(data.masterData); 
} 
if (data.savedTerms) { 
savedTerms = { 
kunden: Array.isArray(data.savedTerms.kunden) ? data.savedTerms.kunden : [], 
projekte: Array.isArray(data.savedTerms.projekte) ? data.savedTerms.projekte : [], 
taetigkeiten: Array.isArray(data.savedTerms.taetigkeiten) ? data.savedTerms.taetigkeiten : [...DEFAULT_TASKS], 
materialien: Array.isArray(data.savedTerms.materialien) ? data.savedTerms.materialien : [...DEFAULT_MATERIALS] 
}; 
} 
if (Array.isArray(data.savedReports)) { 
savedReports = data.savedReports.map((r) => {
const normalized = normalizeReport(r);
const fList = Array.isArray(normalized.fotos) ? normalized.fotos : [];
const syncedCount = fList.filter((p) => p && p.cloudSynced).length;
normalized.cloudPhotoCount = fList.length > 0 ? syncedCount : Number(r.cloudPhotoCount || 0);
return normalized;
}); 
try {
 await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
} catch (storageErr) {
 showToast('Fehler beim Speichern der importierten Nachweise in IndexedDB.', 'error');
} 
} 
} else { 
if (data.masterData) { 
if (Array.isArray(data.masterData.customers)) { 
data.masterData.customers.forEach((impCust) => { 
if (!impCust?.name) return; 
const exists = masterData.customers.find( 
(c) => c.name.toLowerCase() === impCust.name.trim().toLowerCase() 
); 
if (!exists) { 
masterData.customers.push({ 
id: impCust.id || 'cust-' + Math.random().toString(36).substring(2, 8), 
name: impCust.name.trim(), 
address: impCust.address || '', 
defaultProject: impCust.defaultProject || '', 
hourlyRate: impCust.hourlyRate ?? '', 
note: impCust.note || '' 
}); 
} else { 
if (!exists.address && impCust.address) exists.address = impCust.address; 
if (!exists.defaultProject && impCust.defaultProject) exists.defaultProject = impCust.defaultProject; 
if (!exists.note && impCust.note) exists.note = impCust.note; 
} 
}); 
} 

if (Array.isArray(data.masterData.projects)) { 
data.masterData.projects.forEach((impProj) => { 
if (!impProj?.name) return; 
const exists = masterData.projects.find( 
(p) => p.name.toLowerCase() === impProj.name.trim().toLowerCase() 
); 
if (!exists) { 
masterData.projects.push({ 
id: impProj.id || 'proj-' + Math.random().toString(36).substring(2, 8), 
name: impProj.name.trim(), 
customerName: impProj.customerName || '', 
address: impProj.address || '' 
}); 
} 
}); 
} 

if (data.masterData.numbering && typeof data.masterData.numbering.nextNumber === 'number') { 
masterData.numbering.nextNumber = Math.max( 
masterData.numbering.nextNumber, 
data.masterData.numbering.nextNumber 
); 
} 
} 

if (data.savedTerms) { 
['kunden', 'projekte', 'taetigkeiten', 'materialien'].forEach((key) => { 
if (Array.isArray(data.savedTerms[key])) { 
savedTerms[key] = Array.from(new Set([...savedTerms[key], ...data.savedTerms[key]])); 
} 
}); 
} 

if (Array.isArray(data.savedReports)) { 
data.savedReports.forEach((impRep) => { 
if (!impRep?.id) return; 
const normalizedImp = normalizeReport(impRep);
const impFotos = Array.isArray(normalizedImp.fotos) ? normalizedImp.fotos : [];
const syncedCount = impFotos.filter((p) => p && p.cloudSynced).length;
normalizedImp.cloudPhotoCount = impFotos.length > 0 ? syncedCount : Number(impRep.cloudPhotoCount || 0);

const idx = savedReports.findIndex((r) => r.id === normalizedImp.id); 
if (idx === -1) { 
savedReports.push(normalizedImp); 
} else {
const localFotos = Array.isArray(savedReports[idx].fotos) ? savedReports[idx].fotos : [];
if (localFotos.length === 0 && impFotos.length > 0) {
 savedReports[idx] = {
 ...savedReports[idx],
 ...normalizedImp,
 fotos: impFotos,
 cloudPhotoCount: normalizedImp.cloudPhotoCount
 };
}
}
}); 
try {
 await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
} catch (storageErr) {
 showToast('Fehler beim Speichern der importierten Nachweise in IndexedDB.', 'error');
} 
} 
} 

saveMasterData(); 
try { localStorage.setItem(STORAGE_KEY_HISTORY_TERMS, JSON.stringify(savedTerms)); } catch (e) {} 
updateStorageQuotaUI(); 
renderDatalists(); 
renderCompanyBranding(); 
renderMasterDataUI(); 
updateArchiveBadge(); 
showToast( 
mode === 'replace' 
? 'Sicherung erfolgreich wiederhergestellt!' 
: 'Sicherung erfolgreich zusammengeführt!', 
'success' 
); 
} catch (err) { 
showToast('Fehler beim Lesen der Sicherungsdatei.', 'error'); 
} 
} 
