/* ==========================================================================
   app.js – Hauptsteuerung für Digitaler Leistungsnachweis
   Schreinerei Edwin Felten
   Inkl. automatischer Cloud-Synchronisation (syncFromCloud), Bereinigung
   von Firestore-Timestamps für IndexedDB und sofortigem UI-Refresh.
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
     * Aktualisiert die Oberfläche nach dem Laden oder Synchronisieren der Daten.
     */
    function refreshUI() {
        if (window.UI) {
            if (typeof UI.renderReports === "function") {
                UI.renderReports();
            } else if (typeof UI.renderReportList === "function") {
                UI.renderReportList();
            } else if (typeof UI.render === "function") {
                UI.render();
            }
            if (typeof UI.renderMasterData === "function") {
                UI.renderMasterData();
            }
        } else if (typeof window.renderReports === "function") {
            window.renderReports();
        }
    }

    /**
     * Synchronisiert Stammdaten und Leistungsnachweise aus Firestore nach IndexedDB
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
                const masterData = await Cloud.fetchMasterData();
                if (masterData) {
                    const cleanMaster = sanitizeForIndexedDB(masterData);
                    if (window.Storage) {
                        if (typeof Storage.saveMasterData === "function") {
                            await Storage.saveMasterData(cleanMaster);
                        } else if (typeof Storage.setMasterData === "function") {
                            await Storage.setMasterData(cleanMaster);
                        }
                    }
                    if (typeof window.masterData !== "undefined") {
                        window.masterData = cleanMaster;
                    }
                    console.log("syncFromCloud: Stammdaten lokal aktualisiert.");
                }
            }

            // 3. Alle Leistungsnachweise aus Firestore laden
            if (typeof Cloud.fetchReports === "function") {
                const cloudReports = await Cloud.fetchReports();
                if (Array.isArray(cloudReports) && cloudReports.length > 0) {
                    const cleanedReports = cloudReports
                        .filter((r) => r && r.id)
                        .map(sanitizeForIndexedDB);

                    if (window.Storage) {
                        if (typeof Storage.saveReport === "function") {
                            for (const report of cleanedReports) {
                                await Storage.saveReport(report);
                            }
                        } else if (typeof Storage.saveAllReports === "function") {
                            await Storage.saveAllReports(cleanedReports);
                        } else if (typeof Storage.putReport === "function") {
                            for (const report of cleanedReports) {
                                await Storage.putReport(report);
                            }
                        }
                    }

                    // Globale State-Variable ggf. aktualisieren
                    if (typeof window.reports !== "undefined") {
                        window.reports = cleanedReports;
                    }

                    console.log(`syncFromCloud: ${cleanedReports.length} Leistungsnachweise in IndexedDB gespeichert.`);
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

        // 1. Lokalen Speicher (IndexedDB) initialisieren, falls vorhanden
        if (window.Storage && typeof Storage.init === "function") {
            try {
                await Storage.init();
            } catch (err) {
                console.warn("App: Storage.init Warnung:", err);
            }
        }

        // 2. Zuerst vorhandene lokale Daten sofort anzeigen (Offline-First)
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
