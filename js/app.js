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
