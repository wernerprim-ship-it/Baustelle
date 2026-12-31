/* ==========================================================================
   app.js – Hauptsteuerung für Digitaler Leistungsnachweis
   Schreinerei Edwin Felten
   Inkl. automatischer Cloud-Synchronisation (syncFromCloud), Bereinigung
   von Firestore-Timestamps für IndexedDB, direkter Anbindung an storage.js
   (savedReports, masterData, idbStore, loadAllStorage) und sofortigem UI-Refresh.
   ========================================================================== */

(function () {
    "use strict";

    let isSyncing = false;

    /**
     * Bereinigt Firestore-Spezialobjekte (z. B. Timestamp mit .toMillis()),
     * damit IndexedDB sie problemlos klonen und speichern kann (verhindert DataCloneError).
     */
    function sanitizeForIndexedDB(obj) {
        if (!obj || typeof obj !== "object") return obj;
        const copy = Array.isArray(obj) ? [] : {};
        for (const [key, value] of Object.entries(obj)) {
            if (value && typeof value === "object" && typeof value.toMillis === "function") {
                copy[key] = value.toMillis();
            } else if (value && typeof value === "object") {
                copy[key] = sanitizeForIndexedDB(value);
            } else {
                copy[key] = value;
            }
        }
        return copy;
    }

    /**
     * Aktualisiert die Oberfläche mit den echten Funktionen aus storage.js / ui.js.
     */
    function refreshUI() {
        if (typeof window.renderDatalists === "function") window.renderDatalists();
        if (typeof window.renderMasterDataUI === "function") window.renderMasterDataUI();
        if (typeof window.renderCompanyBranding === "function") window.renderCompanyBranding();
        if (typeof window.renderHistoryList === "function") window.renderHistoryList();
        if (typeof window.updateArchiveBadge === "function") window.updateArchiveBadge();
        if (typeof window.renderBackupStats === "function") window.renderBackupStats();
        if (typeof window.updateStorageQuotaUI === "function") window.updateStorageQuotaUI();
    }

    /**
     * Synchronisiert Stammdaten und Leistungsnachweise aus Firestore nach IndexedDB / savedReports
     * und rendert die Oberfläche anschließend sofort neu.
     */
    async function syncFromCloud() {
        if (isSyncing) return;
        if (!window.Cloud) {
            console.warn("syncFromCloud: window.Cloud ist nicht verfügbar.");
            return;
        }

        isSyncing = true;
        try {
            // 1. Auf abgeschlossenen Login-Status warten
            if (typeof Cloud.waitForAuth === "function") {
                const user = await Cloud.waitForAuth();
                if (!user) {
                    console.warn("syncFromCloud: Kein Benutzer angemeldet – Abbruch.");
                    return;
                }
            }

            // 2. Stammdaten aus Firestore laden und lokal speichern
            if (typeof Cloud.fetchMasterData === "function") {
                const cloudMaster = await Cloud.fetchMasterData();
                if (cloudMaster) {
                    const cleanMaster = sanitizeForIndexedDB(cloudMaster);
                    if (typeof masterData !== "undefined" && typeof DEFAULT_MASTER_DATA !== "undefined") {
                        masterData = {
                            ...DEFAULT_MASTER_DATA,
                            ...cleanMaster,
                            company: {
                                ...(typeof DEFAULT_COMPANY_DATA !== "undefined" ? DEFAULT_COMPANY_DATA : {}),
                                ...(cleanMaster.company || {})
                            },
                            billing: {
                                ...(typeof DEFAULT_BILLING_DATA !== "undefined" ? DEFAULT_BILLING_DATA : {}),
                                ...(cleanMaster.billing || {}),
                                rates: {
                                    ...(typeof DEFAULT_QUALIFICATION_RATES !== "undefined" ? DEFAULT_QUALIFICATION_RATES : {}),
                                    ...(cleanMaster.billing?.rates || {})
                                }
                            },
                            numbering: {
                                ...(DEFAULT_MASTER_DATA.numbering || {}),
                                ...(cleanMaster.numbering || {})
                            },
                            customers: Array.isArray(cleanMaster.customers) ? cleanMaster.customers : [],
                            projects: Array.isArray(cleanMaster.projects) ? cleanMaster.projects : []
                        };
                        try {
                            if (typeof STORAGE_KEY_MASTERDATA !== "undefined") {
                                localStorage.setItem(STORAGE_KEY_MASTERDATA, JSON.stringify(masterData));
                            }
                        } catch (e) {
                            console.warn("syncFromCloud: localStorage für masterData nicht beschreibbar:", e);
                        }
                    }
                    console.log("syncFromCloud: Stammdaten lokal aktualisiert.");
                }
            }

            // 3. Alle Leistungsnachweise aus Firestore laden & in savedReports / IndexedDB speichern
            if (typeof Cloud.fetchReports === "function") {
                const cloudReports = await Cloud.fetchReports();
                if (Array.isArray(cloudReports) && cloudReports.length > 0) {
                    const norm = (r) => (typeof window.normalizeReport === "function" ? window.normalizeReport(r) : r);
                    const cleanedReports = cloudReports
                        .filter((r) => r && r.id)
                        .map(sanitizeForIndexedDB)
                        .map(norm);

                    // Direkt in die globale Variable savedReports schreiben (aus storage.js / ui.js)
                    if (typeof savedReports !== "undefined") {
                        savedReports = cleanedReports;
                    } else {
                        window.savedReports = cleanedReports;
                    }

                    // Direkt in IndexedDB über idbStore aus storage.js speichern
                    if (window.idbStore && typeof STORAGE_KEY_REPORTS !== "undefined") {
                        await window.idbStore.set(STORAGE_KEY_REPORTS, cleanedReports);
                    }

                    console.log(`syncFromCloud: ${cleanedReports.length} Leistungsnachweise in savedReports & IndexedDB gespeichert.`);
                }
            }

            // 4. Oberfläche sofort neu rendern
            refreshUI();
        } catch (err) {
            console.error("syncFromCloud Fehler:", err);
        } finally {
            isSyncing = false;
        }
    }

    /**
     * Initialisiert die gesamte Anwendung beim Laden der Seite.
     */
    async function initApp() {
        console.log("App: Initialisiere Digitaler Leistungsnachweis...");

        // 1. Vorhandene lokale Daten aus storage.js laden (Offline-First)
        if (typeof window.loadAllStorage === "function") {
            try {
                await window.loadAllStorage();
            } catch (err) {
                console.warn("App: loadAllStorage Warnung:", err);
            }
        }

        // 2. Zuerst vorhandene lokale Daten sofort anzeigen
        refreshUI();

        // 3. Cloud / Firebase initialisieren
        if (window.Cloud && typeof Cloud.initCloud === "function") {
            Cloud.initCloud();
        }

        // 4. Cloud-Daten nach erfolgreichem Login abrufen und UI aktualisieren
        await syncFromCloud();

        // 5. Auth-Status-Wechsel überwachen (z. B. nach frischem Login im Inkognitomodus)
        if (typeof firebase !== "undefined" && typeof firebase.auth === "function") {
            firebase.auth().onAuthStateChanged((user) => {
                if (user) {
                    syncFromCloud();
                }
            });
        }
    }

    // Öffentliche API bereitstellen
    window.App = window.App || {};
    window.App.init = initApp;
    window.App.syncFromCloud = syncFromCloud;
    window.App.refreshUI = refreshUI;
    window.App.sanitizeForIndexedDB = sanitizeForIndexedDB;

    // Automatischer Start, sobald das DOM geladen ist
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initApp);
    } else {
        initApp();
    }
})();

'use strict';

/**
 * js/storage.js
 * Lokale Speicherung (IndexedDB mit localStorage-Fallback),
 * Entwurfs-, Archiv- & Stammdatenverwaltung sowie JSON-Sicherung & Wiederherstellung.
 * Hinweis: Als klassisches Skript (<script defer src="js/storage.js">) eingebunden – OHNE ES-Module `export`.
 */

const STORAGE_KEY = 'stundenzettel_nachweise_v1';
const IDB_DB_NAME = 'stundenzettel_db_v1';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'kv_store';

let _idbPromise = null;

function openIdbDatabase() {
    if (_idbPromise) return _idbPromise;
    _idbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB ist in diesem Browser nicht verfügbar.'));
            return;
        }
        const request = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
                db.createObjectStore(IDB_STORE_NAME);
            }
        };
        request.onsuccess = (event) => {
            const db = event.target.result;
            db.onversionchange = () => {
                db.close();
                _idbPromise = null;
            };
            resolve(db);
        };
        request.onerror = () => {
            _idbPromise = null;
            reject(request.error || new Error('IndexedDB konnte nicht geöffnet werden.'));
        };
        request.onblocked = () => {
            console.warn('IndexedDB Upgrade ist blockiert.');
        };
    });
    return _idbPromise;
}

const idbStore = {
    async get(key) {
        try {
            const db = await openIdbDatabase();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE_NAME, 'readonly');
                const store = tx.objectStore(IDB_STORE_NAME);
                const req = store.get(key);
                req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
                req.onerror = () => reject(req.error || new Error('IndexedDB Lesefehler'));
            });
        } catch (err) {
            console.warn('idbStore.get Fallback auf localStorage:', err);
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : null;
            } catch {
                return null;
            }
        }
    },

    async set(key, value) {
        try {
            const db = await openIdbDatabase();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
                const store = tx.objectStore(IDB_STORE_NAME);
                store.put(value, key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error || new Error('IndexedDB Schreibfehler'));
                tx.onabort = () => reject(tx.error || new Error('IndexedDB Transaktion abgebrochen'));
            });
        } catch (err) {
            console.warn('idbStore.set Fallback auf localStorage:', err);
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (lsErr) {
                throw lsErr;
            }
        }
    },

    async delete(key) {
        try {
            const db = await openIdbDatabase();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
                const store = tx.objectStore(IDB_STORE_NAME);
                store.delete(key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error || new Error('IndexedDB Löschfehler'));
                tx.onabort = () => reject(tx.error || new Error('IndexedDB Transaktion abgebrochen'));
            });
        } catch (err) {
            console.warn('idbStore.delete Fallback auf localStorage:', err);
            try {
                localStorage.removeItem(key);
                return true;
            } catch {
                return false;
            }
        }
    }
};


// =========================================================================
// JSON-BACKUP: IMPORT / WIEDERHERSTELLUNG
// =========================================================================
async function handleBackupFileImport(file) {
    if (!file) return;
    try {
        const text = await file.text();
        const data = safeJsonParse(text);
        if (!data || typeof data !== 'object') {
            if (typeof showToast === 'function') showToast('Ungültige JSON-Datei.', 'error');
            return;
        }

        const type = data.type || '';
        const norm = (r) => (typeof normalizeReport === 'function' ? normalizeReport(r) : r);

        // Fall 1: Einzel-Sicherung
        if (type === 'stundenzettel_single_backup' && data.report) {
            const rep = norm(data.report);
            const idx = savedReports.findIndex((r) => r.id === rep.id);
            if (idx >= 0) {
                const ok = typeof showConfirmDialog === 'function'
                    ? await showConfirmDialog({
                        title: `Beleg „${rep.id}“ existiert bereits`,
                        message: 'Möchten Sie den bestehenden Nachweis im Archiv durch die Backup-Datei überschreiben?',
                        confirmText: 'Überschreiben',
                        confirmColor: 'brand'
                    })
                    : true;
                if (!ok) return;
                savedReports[idx] = rep;
            } else {
                savedReports.unshift(rep);
            }
            await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
            currentReport = JSON.parse(JSON.stringify(rep));
            await saveDraft();
            if (typeof renderHeaderFields === 'function') renderHeaderFields();
            if (typeof renderBillingFields === 'function') renderBillingFields();
            if (typeof renderPositions === 'function') renderPositions();
            if (typeof renderPhotos === 'function') renderPhotos();
            if (typeof renderSignatures === 'function') renderSignatures();
            if (typeof updateArchiveBadge === 'function') updateArchiveBadge();
            if (typeof renderHistoryList === 'function') renderHistoryList();
            renderBackupStats();
            if (typeof showToast === 'function') showToast(`Einzelsicherung (${rep.id}) wiederhergestellt.`, 'success');
            return;
        }

        // Fall 2: Stammdaten-Sicherung
        if (type === 'stundenzettel_masterdata_backup' && data.masterData) {
            const md = data.masterData;
            masterData = {
                ...DEFAULT_MASTER_DATA,
                ...md,
                company: { ...DEFAULT_COMPANY_DATA, ...(md.company || {}) },
                billing: {
                    ...DEFAULT_BILLING_DATA,
                    ...(md.billing || {}),
                    rates: { ...DEFAULT_QUALIFICATION_RATES, ...(md.billing?.rates || {}) }
                },
                numbering: { ...DEFAULT_MASTER_DATA.numbering, ...(md.numbering || {}) },
                customers: Array.isArray(md.customers) ? md.customers : [],
                projects: Array.isArray(md.projects) ? md.projects : []
            };
            saveMasterData();

            if (data.savedTerms && typeof data.savedTerms === 'object') {
                savedTerms = {
                    kunden: Array.isArray(data.savedTerms.kunden) ? data.savedTerms.kunden : savedTerms.kunden,
                    projekte: Array.isArray(data.savedTerms.projekte) ? data.savedTerms.projekte : savedTerms.projekte,
                    taetigkeiten: Array.isArray(data.savedTerms.taetigkeiten) ? data.savedTerms.taetigkeiten : savedTerms.taetigkeiten,
                    materialien: Array.isArray(data.savedTerms.materialien) ? data.savedTerms.materialien : savedTerms.materialien
                };
                try { localStorage.setItem(STORAGE_KEY_HISTORY_TERMS, JSON.stringify(savedTerms)); } catch (e) {}
            }
            if (typeof renderDatalists === 'function') renderDatalists();
            if (typeof renderMasterDataUI === 'function') renderMasterDataUI();
            if (typeof renderCompanyBranding === 'function') renderCompanyBranding();
            renderBackupStats();
            if (typeof showToast === 'function') showToast('Stammdaten erfolgreich wiederhergestellt.', 'success');
            return;
        }

        // Fall 3: Gesamtsicherung (oder Legacy-Array/Objekt)
        if (type === 'stundenzettel_full_backup' || Array.isArray(data.savedReports)) {
            const importedCount = Array.isArray(data.savedReports) ? data.savedReports.length : 0;
            const ok = typeof showConfirmDialog === 'function'
                ? await showConfirmDialog({
                    title: 'Gesamtsicherung wiederherstellen?',
                    message: `Die Backup-Datei enthält ${importedCount} Nachweise sowie Stammdaten. Bestehende Daten werden ersetzt bzw. zusammengeführt.`,
                    confirmText: 'Wiederherstellen',
                    confirmColor: 'brand'
                })
                : true;
            if (!ok) return;

            if (data.masterData && typeof data.masterData === 'object') {
                const md = data.masterData;
                masterData = {
                    ...DEFAULT_MASTER_DATA,
                    ...md,
                    company: { ...DEFAULT_COMPANY_DATA, ...(md.company || {}) },
                    billing: {
                        ...DEFAULT_BILLING_DATA,
                        ...(md.billing || {}),
                        rates: { ...DEFAULT_QUALIFICATION_RATES, ...(md.billing?.rates || {}) }
                    },
                    numbering: { ...DEFAULT_MASTER_DATA.numbering, ...(md.numbering || {}) },
                    customers: Array.isArray(md.customers) ? md.customers : [],
                    projects: Array.isArray(md.projects) ? md.projects : []
                };
                saveMasterData();
            }

            if (data.savedTerms && typeof data.savedTerms === 'object') {
                savedTerms = {
                    kunden: Array.isArray(data.savedTerms.kunden) ? data.savedTerms.kunden : savedTerms.kunden,
                    projekte: Array.isArray(data.savedTerms.projekte) ? data.savedTerms.projekte : savedTerms.projekte,
                    taetigkeiten: Array.isArray(data.savedTerms.taetigkeiten) ? data.savedTerms.taetigkeiten : savedTerms.taetigkeiten,
                    materialien: Array.isArray(data.savedTerms.materialien) ? data.savedTerms.materialien : savedTerms.materialien
                };
                try { localStorage.setItem(STORAGE_KEY_HISTORY_TERMS, JSON.stringify(savedTerms)); } catch (e) {}
            }

            if (Array.isArray(data.savedReports)) {
                savedReports = data.savedReports.map(norm);
                await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
            }

            if (data.currentReport && typeof data.currentReport === 'object') {
                currentReport = norm(data.currentReport);
                await saveDraft();
            }

            if (typeof renderDatalists === 'function') renderDatalists();
            if (typeof renderMasterDataUI === 'function') renderMasterDataUI();
            if (typeof renderHeaderFields === 'function') renderHeaderFields();
            if (typeof renderBillingFields === 'function') renderBillingFields();
            if (typeof renderPositions === 'function') renderPositions();
            if (typeof renderPhotos === 'function') renderPhotos();
            if (typeof renderSignatures === 'function') renderSignatures();
            if (typeof updateArchiveBadge === 'function') updateArchiveBadge();
            if (typeof renderHistoryList === 'function') renderHistoryList();
            if (typeof updateStorageQuotaUI === 'function') updateStorageQuotaUI();
            renderBackupStats();
            if (typeof showToast === 'function') showToast(`Gesamtsicherung (${savedReports.length} Nachweise) wiederhergestellt.`, 'success');
            return;
        }

        if (typeof showToast === 'function') showToast('Unbekanntes Backup-Format.', 'warning');
    } catch (err) {
        console.error('Fehler beim Importieren des Backups:', err);
        if (typeof showToast === 'function') showToast('Fehler beim Lesen der Backup-Datei.', 'error');
    }
}

if (typeof window !== 'undefined') {
    window.idbStore = idbStore;
}

// =========================================================================
// HILFSFUNKTIONEN
// =========================================================================
function sanitizeFilename(text) {
    return String(text || 'unbekannt')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .substring(0, 60);
}

function getDateStamp() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
}

function triggerJsonDownload(data, filename) {
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeJsonParse(raw, fallback = null) {
    if (!raw || typeof raw !== 'string') return fallback;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

// =========================================================================
// KLASSISCHE localStorage-WRAPPER (Abwärtskompatibilität)
// =========================================================================
function loadNachweise() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error('Fehler beim Laden aus localStorage:', err);
        return [];
    }
}

function saveNachweise(nachweise) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nachweise));
        return true;
    } catch (err) {
        console.error('Fehler beim Speichern in localStorage:', err);
        return false;
    }
}

function saveSingleNachweis(nachweis) {
    if (!nachweis || !nachweis.id) {
        throw new Error('Nachweis benötigt eine eindeutige ID.');
    }
    const list = loadNachweise();
    const index = list.findIndex((item) => String(item.id) === String(nachweis.id));
    if (index >= 0) {
        list[index] = { ...list[index], ...nachweis, updatedAt: new Date().toISOString() };
    } else {
        list.push({ ...nachweis, createdAt: nachweis.createdAt || new Date().toISOString() });
    }
    saveNachweise(list);
    return list;
}

// =========================================================================
// HAUPT-SPEICHERFUNKTIONEN (von app.js, ui.js, media.js aufgerufen)
// =========================================================================
async function loadAllStorage() {
    // 1. UI-Einstellungen
    try {
        const savedPrefs = safeJsonParse(localStorage.getItem(STORAGE_KEY_PREFS));
        if (savedPrefs && typeof savedPrefs === 'object') {
            uiPrefs = { ...DEFAULT_UI_PREFS, ...savedPrefs };
        }
    } catch (e) {
        console.warn('Fehler beim Laden von uiPrefs:', e);
    }

    // 2. Autocomplete-Verlauf
    try {
        const terms = safeJsonParse(localStorage.getItem(STORAGE_KEY_HISTORY_TERMS));
        if (terms && typeof terms === 'object') {
            savedTerms = {
                kunden: Array.isArray(terms.kunden) ? terms.kunden : [],
                projekte: Array.isArray(terms.projekte) ? terms.projekte : [],
                taetigkeiten: Array.isArray(terms.taetigkeiten) ? terms.taetigkeiten : [],
                materialien: Array.isArray(terms.materialien) ? terms.materialien : []
            };
        }
    } catch (e) {
        console.warn('Fehler beim Laden von savedTerms:', e);
    }

    // 3. Stammdaten (Firma, Kunden, Projekte, Nummernkreis, Abrechnung)
    try {
        const md = safeJsonParse(localStorage.getItem(STORAGE_KEY_MASTERDATA));
        if (md && typeof md === 'object') {
            masterData = {
                ...DEFAULT_MASTER_DATA,
                ...md,
                company: { ...DEFAULT_COMPANY_DATA, ...(md.company || {}) },
                billing: {
                    ...DEFAULT_BILLING_DATA,
                    ...(md.billing || {}),
                    rates: { ...DEFAULT_QUALIFICATION_RATES, ...(md.billing?.rates || {}) }
                },
                numbering: { ...DEFAULT_MASTER_DATA.numbering, ...(md.numbering || {}) },
                customers: Array.isArray(md.customers) ? md.customers : [],
                projects: Array.isArray(md.projects) ? md.projects : []
            };
        }
    } catch (e) {
        console.warn('Fehler beim Laden von masterData:', e);
    }

    // 4. Archiv (IndexedDB mit Migration aus localStorage)
    try {
        let reports = await idbStore.get(STORAGE_KEY_REPORTS);
        if (!Array.isArray(reports)) {
            const legacy = safeJsonParse(localStorage.getItem(STORAGE_KEY_REPORTS));
            if (Array.isArray(legacy)) {
                reports = legacy;
                await idbStore.set(STORAGE_KEY_REPORTS, reports);
            } else {
                reports = [];
            }
        }
        savedReports = reports.map((r) => (typeof normalizeReport === 'function' ? normalizeReport(r) : r));
    } catch (e) {
        console.warn('Fehler beim Laden des Archivs:', e);
        savedReports = [];
    }

    // 5. Aktueller Entwurf (IndexedDB mit Fallback auf localStorage)
    try {
        let draft = await idbStore.get(STORAGE_KEY_DRAFT);
        if (!draft) {
            draft = safeJsonParse(localStorage.getItem(STORAGE_KEY_DRAFT));
        }
        if (draft && typeof draft === 'object') {
            currentReport = typeof normalizeReport === 'function' ? normalizeReport(draft) : draft;
        } else {
            currentReport = typeof createEmptyReport === 'function'
                ? createEmptyReport(false)
                : { id: 'LN-0001', positionen: [], fotos: [] };
        }
    } catch (e) {
        console.warn('Fehler beim Laden des Entwurfs:', e);
        currentReport = typeof createEmptyReport === 'function'
            ? createEmptyReport(false)
            : { id: 'LN-0001', positionen: [], fotos: [] };
    }
}

async function saveDraft() {
    try {
        currentReport.updatedAt = new Date().toISOString();
        await idbStore.set(STORAGE_KEY_DRAFT, currentReport);
        if (typeof updateArchiveBadge === 'function') updateArchiveBadge();
        return true;
    } catch (err) {
        console.error('Fehler beim Speichern des Entwurfs:', err);
        if (typeof showToast === 'function') {
            showToast('Entwurf konnte lokal nicht gespeichert werden (Speicher voll?).', 'error');
        }
        return false;
    }
}

function saveMasterData() {
    try {
        localStorage.setItem(STORAGE_KEY_MASTERDATA, JSON.stringify(masterData));
        if (typeof window !== 'undefined' && window.Cloud?.pushMasterData) {
            window.Cloud.pushMasterData(masterData);
        }
        return true;
    } catch (err) {
        console.error('Fehler beim Speichern der Stammdaten:', err);
        return false;
    }
}

function saveUiPrefs() {
    try {
        localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(uiPrefs));
        return true;
    } catch (err) {
        console.error('Fehler beim Speichern der UI-Einstellungen:', err);
        return false;
    }
}


// Alias-Funktion für app.js (Bugfix)
function savePrefs() {
    return saveUiPrefs();
}

function isReportDirtyComparedToSaved(report = currentReport) {
    if (!report || !report.id) return false;
    const saved = savedReports.find((r) => r.id === report.id);
    if (!saved) return false;
    try {
        const clean = (obj) => {
            const copy = JSON.parse(JSON.stringify(obj));
            delete copy.updatedAt;
            return JSON.stringify(copy);
        };
        return clean(report) !== clean(saved);
    } catch {
        return false;
    }
}

async function updateStorageQuotaUI() {
    const barEl = document.getElementById('storage-quota-bar');
    const textEl = document.getElementById('storage-quota-text');
    if (!barEl && !textEl) return;
    try {
        if (navigator.storage && typeof navigator.storage.estimate === 'function') {
            const est = await navigator.storage.estimate();
            const usageMB = ((est.usage || 0) / (1024 * 1024)).toFixed(1);
            const quotaMB = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
            const pct = est.quota ? Math.min(100, Math.round(((est.usage || 0) / est.quota) * 100)) : 0;
            if (barEl) barEl.style.width = `${pct}%`;
            if (textEl) textEl.textContent = `${usageMB.replace('.', ',')} MB von ca. ${quotaMB} MB belegt (${pct} %)`;
        } else if (textEl) {
            textEl.textContent = 'IndexedDB aktiv (Schätzung nicht verfügbar)';
        }
    } catch {
        if (textEl) textEl.textContent = 'IndexedDB aktiv';
    }
}

function renderBackupStats() {
    const lastBackupEl = document.getElementById('backup-last-date');
    const repCountEl = document.getElementById('backup-reports-count');
    const custCountEl = document.getElementById('backup-customers-count');
    const projCountEl = document.getElementById('backup-projects-count');

    const lastIso = localStorage.getItem(STORAGE_KEY_LAST_BACKUP);
    if (lastBackupEl) {
        lastBackupEl.textContent = typeof formatDateTimeGerman === 'function'
            ? formatDateTimeGerman(lastIso)
            : (lastIso || 'Noch keine Sicherung erstellt');
    }
    if (repCountEl) repCountEl.textContent = String(savedReports.length);
    if (custCountEl) custCountEl.textContent = String((masterData.customers || []).length);
    if (projCountEl) projCountEl.textContent = String((masterData.projects || []).length);
}

// =========================================================================
// JSON-BACKUP: EXPORT (Einzel, Stammdaten, Vollständig)
// =========================================================================
function exportSingleReportBackup(report = currentReport) {
    if (!report) {
        if (typeof showToast === 'function') showToast('Kein Nachweis zum Exportieren vorhanden.', 'warning');
        return;
    }
    const payload = {
        type: 'stundenzettel_single_backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        report: JSON.parse(JSON.stringify(report))
    };
    const safeId = sanitizeFilename(report.id || 'Entwurf');
    const safeKunde = sanitizeFilename(report.kunde || 'Kunde');
    const filename = `Leistungsnachweis_${safeId}_${safeKunde}_${getDateStamp()}.json`;
    triggerJsonDownload(payload, filename);
    if (typeof showToast === 'function') showToast(`Einzelsicherung (${report.id || 'Entwurf'}) heruntergeladen.`, 'success');
}

function exportBackupSingle(report) {
    return exportSingleReportBackup(report);
}

function exportMasterDataBackup() {
    const payload = {
        type: 'stundenzettel_masterdata_backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        masterData: JSON.parse(JSON.stringify(masterData)),
        savedTerms: JSON.parse(JSON.stringify(savedTerms))
    };
    triggerJsonDownload(payload, `Stammdaten_Sicherung_${getDateStamp()}.json`);
    localStorage.setItem(STORAGE_KEY_LAST_BACKUP, new Date().toISOString());
    renderBackupStats();
    if (typeof showToast === 'function') showToast('Stammdaten-Sicherung (JSON) heruntergeladen.', 'success');
}

function exportFullBackup() {
    const payload = {
        type: 'stundenzettel_full_backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        masterData: JSON.parse(JSON.stringify(masterData)),
        savedTerms: JSON.parse(JSON.stringify(savedTerms)),
        savedReports: JSON.parse(JSON.stringify(savedReports)),
        currentReport: JSON.parse(JSON.stringify(currentReport))
    };
    triggerJsonDownload(payload, `Stundenzettel_Gesamtsicherung_${getDateStamp()}.json`);
    localStorage.setItem(STORAGE_KEY_LAST_BACKUP, new Date().toISOString());
    renderBackupStats();
    if (typeof showToast === 'function') showToast(`Gesamtsicherung (${savedReports.length} Nachweise) heruntergeladen.`, 'success');
}
if (typeof window !== 'undefined') {
    window.loadAllStorage = loadAllStorage;
    window.saveDraft = saveDraft;
    window.saveMasterData = saveMasterData;
    window.saveUiPrefs = saveUiPrefs;
    window.isReportDirtyComparedToSaved = isReportDirtyComparedToSaved;
    window.updateStorageQuotaUI = updateStorageQuotaUI;
    window.renderBackupStats = renderBackupStats;
    window.exportSingleReportBackup = exportSingleReportBackup;
    window.exportBackupSingle = exportBackupSingle;
    window.exportMasterDataBackup = exportMasterDataBackup;
    window.exportFullBackup = exportFullBackup;
    window.handleBackupFileImport = handleBackupFileImport;
    window.savePrefs = savePrefs;
}
