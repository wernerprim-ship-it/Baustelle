/**
 * storage.js
 * Lokale Speicherung (localStorage) sowie JSON-Sicherung & Wiederherstellung
 * - Gesamtsicherung aller Nachweise
 * - Einzelsicherung eines einzelnen Nachweises (JSON)
 * - Import (erkennt automatisch Einzel-Nachweis oder Gesamtsicherung)
 */

const STORAGE_KEY = 'stundenzettel_nachweise_v1';

/**
 * Alle Nachweise aus dem localStorage laden
 * @returns {Array<Object>}
 */
export function loadNachweise() {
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

/**
 * Alle Nachweise im localStorage speichern
 * @param {Array<Object>} nachweise
 */
export function saveNachweise(nachweise) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nachweise));
        return true;
    } catch (err) {
        console.error('Fehler beim Speichern in localStorage:', err);
        return false;
    }
}

/**
 * Einen einzelnen Nachweis speichern oder aktualisieren
 * @param {Object} nachweis
 */
export function saveSingleNachweis(nachweis) {
    if (!nachweis || !nachweis.id) {
        throw new Error('Nachweis benötigt eine eindeutige ID.');
    }
    const list = loadNachweise();
    const index = list.findIndex(item => String(item.id) === String(nachweis.id));
    if (index >= 0) {
        list[index] = { ...list[index], ...nachweis, updatedAt: new Date().toISOString() };
    } else {
        list.push({ ...nachweis, createdAt: nachweis.createdAt || new Date().toISOString() });
    }
    saveNachweise(list);
    return list;
}

/**
 * Hilfsfunktion: Sicheren Dateinamen erzeugen
 * @param {string} text
 * @returns {string}
 */
function sanitizeFilename(text) {
    return String(text || 'unbekannt')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .substring(0, 60);
}

/**
 * Hilfsfunktion: JSON-Datei im Browser herunterladen
 * @param {Object} data
 * @param {string} filename
 */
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

/**
 * Deutsches Datumsformat für Dateinamen (TT-MM-JJJJ)
 */
function getDateStamp() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
}

/**
 * Gesamtsicherung aller Nachweise als JSON exportieren
 * @param {Array<Object>} [nachweiseOverride] - Optional: aktuelle Liste aus dem App-State
 */
export function exportBackupAll(nachweiseOverride = null) {
    const daten = Array.isArray(nachweiseOverride) ? nachweiseOverride : loadNachweise();
    const payload = {
        app: 'Stundenzettel',
        backupType: 'full',
        version: 1,
        exportedAt: new Date().toISOString(),
        count: daten.length,
        nachweise: daten
    };
    const filename = `Stundenzettel_Gesamtsicherung_${getDateStamp()}.json`;
    triggerJsonDownload(payload, filename);
    return { filename, count: daten.length };
}

/**
 * EINZELNEN Nachweis als JSON exportieren
 * @param {Object|string} nachweisOrId - Entweder das Nachweis-Objekt oder dessen ID
 */
export function exportBackupSingle(nachweisOrId) {
    let nachweis = null;

    if (typeof nachweisOrId === 'object' && nachweisOrId !== null) {
        nachweis = nachweisOrId;
    } else {
        const list = loadNachweise();
        nachweis = list.find(item => String(item.id) === String(nachweisOrId));
    }

    if (!nachweis) {
        throw new Error('Nachweis für die Einzelsicherung nicht gefunden.');
    }

    const payload = {
        app: 'Stundenzettel',
        backupType: 'single',
        version: 1,
        exportedAt: new Date().toISOString(),
        nachweis: nachweis
    };

    const kunde = sanitizeFilename(nachweis.kunde || nachweis.baustelle || nachweis.titel || 'Nachweis');
    const datum = sanitizeFilename(nachweis.datum || getDateStamp());
    const idShort = sanitizeFilename(String(nachweis.id || 'einzeln').slice(-6));
    const filename = `Nachweis_${kunde}_${datum}_${idShort}.json`;

    triggerJsonDownload(payload, filename);
    return { filename, id: nachweis.id };
}

/**
 * JSON-Sicherung einlesen (unterstützt automatisch Gesamtsicherung & Einzelnachweis)
 * @param {File} file
 * @param {'merge'|'replace'} [mode='merge']
 * @returns {Promise<{type: 'single'|'full', importedCount: number, totalCount: number, nachweise: Array<Object>}>}
 */
export function importBackupFile(file, mode = 'merge') {
    return new Promise((resolve, reject) => {
        if (!file) {
            return reject(new Error('Keine Datei ausgewählt.'));
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const parsed = JSON.parse(event.target.result);
                const current = loadNachweise();

                // Fall 1: Einzelner Nachweis (neues Format)
                if (parsed && parsed.backupType === 'single' && parsed.nachweis) {
                    const item = parsed.nachweis;
                    if (!item.id) {
                        item.id = 'imp_' + Date.now();
                    }
                    const updated = saveSingleNachweis(item);
                    return resolve({
                        type: 'single',
                        importedCount: 1,
                        totalCount: updated.length,
                        nachweise: updated
                    });
                }

                // Fall 2: Gesamtsicherung (neues Format oder reines Array)
                let incomingList = null;
                if (parsed && parsed.backupType === 'full' && Array.isArray(parsed.nachweise)) {
                    incomingList = parsed.nachweise;
                } else if (Array.isArray(parsed)) {
                    incomingList = parsed;
                } else if (parsed && Array.isArray(parsed.nachweise)) {
                    incomingList = parsed.nachweise;
                }

                if (incomingList) {
                    let resultList;
                    if (mode === 'replace') {
                        resultList = incomingList;
                    } else {
                        const map = new Map(current.map(item => [String(item.id), item]));
                        for (const item of incomingList) {
                            const id = item.id ? String(item.id) : 'imp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
                            map.set(id, { ...item, id });
                        }
                        resultList = Array.from(map.values());
                    }
                    saveNachweise(resultList);
                    return resolve({
                        type: 'full',
                        importedCount: incomingList.length,
                        totalCount: resultList.length,
                        nachweise: resultList
                    });
                }

                reject(new Error('Unbekanntes JSON-Sicherungsformat.'));
            } catch (err) {
                reject(new Error('Die JSON-Datei konnte nicht gelesen werden: ' + err.message));
            }
        };
        reader.onerror = () => reject(new Error('Fehler beim Lesen der Datei.'));
        reader.readAsText(file, 'utf-8');
    });
}


/**
 * Globaler IndexedDB-Wrapper (idbStore)
 * Behebt: "ReferenceError: idbStore is not defined"
 * Verwendet in media.js, ui.js und app.js
 */
const IDB_DB_NAME = 'SchreinereiLeistungsnachweisDB';
const IDB_STORE_NAME = 'keyval';
const IDB_VERSION = 1;

function openIdbDatabase() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            return reject(new Error('IndexedDB ist in diesem Browser nicht verfügbar.'));
        }
        const request = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
                db.createObjectStore(IDB_STORE_NAME);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('IndexedDB konnte nicht geöffnet werden.'));
        request.onblocked = () => reject(new Error('IndexedDB ist durch einen anderen Tab blockiert.'));
    });
}

export const idbStore = {
    async get(key) {
        try {
            const db = await openIdbDatabase();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE_NAME, 'readonly');
                const store = tx.objectStore(IDB_STORE_NAME);
                const req = store.get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error || new Error('IndexedDB Lesefehler'));
                tx.onabort = () => reject(tx.error || new Error('IndexedDB Transaktion abgebrochen'));
            });
        } catch (err) {
            console.warn('idbStore.get Fallback auf localStorage:', err);
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : undefined;
            } catch {
                return undefined;
            }
        }
    },

    async set(key, value) {
        try {
            const db = await openIdbDatabase();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
                const store = tx.objectStore(IDB_STORE_NAME);
                const req = store.put(value, key);
                tx.oncomplete = () => resolve(true);
                req.onerror = () => reject(req.error || new Error('IndexedDB Schreibfehler'));
                tx.onerror = () => reject(tx.error || new Error('IndexedDB Transaktionsfehler'));
                tx.onabort = () => reject(tx.error || new Error('IndexedDB Transaktion abgebrochen'));
            });
        } catch (err) {
            console.warn('idbStore.set Fallback auf localStorage:', err);
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (lsErr) {
                console.error('Speichern fehlgeschlagen (IndexedDB & localStorage):', lsErr);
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
                const req = store.delete(key);
                tx.oncomplete = () => resolve(true);
                req.onerror = () => reject(req.error || new Error('IndexedDB Löschfehler'));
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

if (typeof window !== 'undefined') {
    window.idbStore = idbStore;
}
