/* ==========================================================================
   app.js – Hauptsteuerung für Digitaler Leistungsnachweis
   Schreinerei Edwin Felten
   Inkl. automatischer Cloud-Synchronisation (syncFromCloud), Bereinigung
   von Firestore-Timestamps für IndexedDB, direkter Anbindung an storage.js
   (savedReports, masterData, idbStore, loadAllStorage), Event-Delegation
   für das Archiv (#history-list) und sofortigem UI-Refresh.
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
        if (typeof window.renderHeaderFields === "function") window.renderHeaderFields();
        if (typeof window.renderBillingFields === "function") window.renderBillingFields();
        if (typeof window.renderPositions === "function") window.renderPositions();
        if (typeof window.renderPhotos === "function") window.renderPhotos();
        if (typeof window.renderSignatures === "function") window.renderSignatures();
        if (typeof window.renderHistoryList === "function") {
            window.renderHistoryList(document.getElementById("history-search")?.value || "");
        }
        if (typeof window.updateArchiveBadge === "function") window.updateArchiveBadge();
        if (typeof window.renderBackupStats === "function") window.renderBackupStats();
        if (typeof window.updateStorageQuotaUI === "function") window.updateStorageQuotaUI();
    }

    /**
     * Registriert die Klick-Handler für die Archiv-Liste (#history-list) per Event-Delegation.
     * So funktionieren Laden, Export, Duplizieren und Löschen auch nach einem Cloud-Sync.
     */
    function attachHistoryListListener() {
        const historyListEl = document.getElementById("history-list");
        if (!historyListEl || historyListEl.dataset.listenerAttached === "true") return;

        historyListEl.dataset.listenerAttached = "true";
        historyListEl.addEventListener("click", async (e) => {
            const btn = e.target.closest("[data-hist-action]");
            if (!btn) return;

            const action = btn.dataset.histAction;
            const reportId = btn.dataset.id;
            if (!reportId || typeof savedReports === "undefined") return;

            const targetReport = savedReports.find((r) => r.id === reportId);
            if (!targetReport) return;

            const norm = (r) => (typeof window.normalizeReport === "function" ? window.normalizeReport(r) : r);

            if (action === "load" || action === "export") {
                // 1. Bericht als aktuellen Entwurf laden
                currentReport = norm(JSON.parse(JSON.stringify(targetReport)));
                if (typeof window.activePositionIndex !== "undefined") activePositionIndex = 0;

                // 2. Falls lokal keine Fotos vorhanden sind, aber Cloud-Fotos existieren -> nachladen
                if (
                    (!Array.isArray(currentReport.fotos) || currentReport.fotos.length === 0) &&
                    Number(currentReport.cloudPhotoCount || 0) > 0 &&
                    window.Cloud?.fetchReportPhotos
                ) {
                    try {
                        const cloudPhotos = await window.Cloud.fetchReportPhotos(currentReport.id);
                        if (Array.isArray(cloudPhotos) && cloudPhotos.length > 0) {
                            currentReport.fotos = cloudPhotos;
                        }
                    } catch (err) {
                        console.warn("Fotos konnten nicht nachgeladen werden:", err);
                    }
                }

                // 3. Als Entwurf speichern und Oberfläche komplett neu rendern
                if (typeof window.saveDraft === "function") await window.saveDraft();
                if (typeof window.renderHeaderFields === "function") window.renderHeaderFields();
                if (typeof window.renderBillingFields === "function") window.renderBillingFields();
                if (typeof window.renderPositions === "function") window.renderPositions();
                if (typeof window.renderPhotos === "function") window.renderPhotos();
                if (typeof window.renderSignatures === "function") window.renderSignatures();
                if (typeof window.updateArchiveBadge === "function") window.updateArchiveBadge();
                if (typeof window.closeHistoryDrawer === "function") window.closeHistoryDrawer();

                if (typeof window.showToast === "function") {
                    window.showToast(`Nachweis (${currentReport.id}) geladen.`, "success");
                }

                if (action === "export" && typeof window.openOutputHubModal === "function") {
                    window.openOutputHubModal();
                }
            } else if (action === "duplicate") {
                const clone = norm(JSON.parse(JSON.stringify(targetReport)));
                if (typeof window.generateNextDocumentId === "function") {
                    clone.id = window.generateNextDocumentId(true);
                } else {
                    clone.id = `${targetReport.id}-KOPIE`;
                }
                clone.updatedAt = new Date().toISOString();
                if (clone.signatures) {
                    clone.signatures.customer = "";
                    clone.signatures.contractor = "";
                }
                savedReports.unshift(clone);
                if (window.idbStore && typeof STORAGE_KEY_REPORTS !== "undefined") {
                    await window.idbStore.set(STORAGE_KEY_REPORTS, savedReports);
                }
                refreshUI();
                if (typeof window.showToast === "function") {
                    window.showToast(`Nachweis als „${clone.id}“ dupliziert.`, "success");
                }
            } else if (action === "delete") {
                const ok = typeof window.showConfirmDialog === "function"
                    ? await window.showConfirmDialog({
                        title: `Nachweis „${reportId}“ löschen?`,
                        message: "Dieser Nachweis wird lokal und aus der Cloud entfernt.",
                        confirmText: "Löschen",
                        confirmColor: "rose"
                    })
                    : confirm(`Nachweis „${reportId}“ wirklich löschen?`);
                if (!ok) return;

                savedReports = savedReports.filter((r) => r.id !== reportId);
                if (window.idbStore && typeof STORAGE_KEY_REPORTS !== "undefined") {
                    await window.idbStore.set(STORAGE_KEY_REPORTS, savedReports);
                }
                if (window.Cloud?.deleteReport) {
                    window.Cloud.deleteReport(reportId);
                }
                refreshUI();
                if (typeof window.showToast === "function") {
                    window.showToast(`Nachweis (${reportId}) gelöscht.`, "info");
                }
            }
        });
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
     * Verbindet die Buttons für Archiv, Stammdaten und Ausgabe-Center
     * direkt mit den vorhandenen globalen Öffnungs-/Schließ-Funktionen.
     */
    function attachDialogButtonListeners() {
        const bindClick = (id, fn) => {
            const el = document.getElementById(id);
            if (!el || el.dataset.dialogBound === "true" || typeof fn !== "function") return;
            el.dataset.dialogBound = "true";
            el.addEventListener("click", (e) => {
                e.preventDefault();
                fn();
            });
        };

        // Archiv (Desktop & Mobil)
        bindClick("btn-open-history", window.openHistoryDrawer);
        bindClick("btn-mobile-top-history", window.openHistoryDrawer);
        bindClick("close-history-btn", window.closeHistoryDrawer);
        bindClick("close-history-footer-btn", window.closeHistoryDrawer);
        bindClick("history-backdrop", window.closeHistoryDrawer);

        // Stammdaten (Desktop & Mobil)
        bindClick("btn-open-masterdata", window.openMasterDataDrawer);
        bindClick("btn-quick-open-customers", window.openMasterDataDrawer);
        bindClick("btn-mobile-pick-customer", window.openMasterDataDrawer);
        bindClick("close-masterdata-btn", window.closeMasterDataDrawer);
        bindClick("close-masterdata-footer-btn", window.closeMasterDataDrawer);
        bindClick("masterdata-backdrop", window.closeMasterDataDrawer);

        // Ausgabe-Center (Desktop & Mobil)
        bindClick("btn-desktop-open-output-hub", window.openOutputHubModal);
        bindClick("btn-mobile-output-hub", window.openOutputHubModal);
        bindClick("close-output-hub-btn", window.closeOutputHubModal);
        bindClick("cancel-output-hub-btn", window.closeOutputHubModal);
    }

    /**
     * Verbindet alle Haupt- und Export-Buttons (Desktop & Mobil)
     * direkt mit den vorhandenen globalen Funktionen.
     */
    function attachActionButtonListeners() {
        const bindClick = (id, fn) => {
            const el = document.getElementById(id);
            if (!el || el.dataset.actionBound === "true" || typeof fn !== "function") return;
            el.dataset.actionBound = "true";
            el.addEventListener("click", (e) => {
                e.preventDefault();
                fn();
            });
        };

        // Speichern (Desktop & Mobil)
        bindClick("btn-save-report", window.saveCurrentReport);
        bindClick("btn-mobile-save", window.saveCurrentReport);

        // Exporte (Ausgabe-Center & Desktop-Menü)
        bindClick("hub-btn-word", window.exportToWord);
        bindClick("btn-export-word", window.exportToWord);
        bindClick("hub-btn-excel", window.exportToExcel);
        bindClick("btn-export-excel", window.exportToExcel);

        // Drucken / PDF
        const doPrint = () => {
            if (typeof window.printReport === "function") window.printReport();
            else window.print();
        };
        bindClick("hub-btn-print", doPrint);
        bindClick("btn-print", doPrint);

        // Position hinzufügen (Fallback auf globales Array, falls ui.js anders heißt)
        const addPosHandler = () => {
            if (typeof window.addPosition === "function") {
                window.addPosition();
            } else if (typeof currentReport !== "undefined" && Array.isArray(currentReport.positions)) {
                currentReport.positions.push({
                    id: "pos-" + Date.now(),
                    start: "",
                    end: "",
                    pause: 0,
                    qualifikation: "Meister",
                    taetigkeit: "",
                    material: "",
                    sonstiges: "",
                    lv: "N"
                });
                if (typeof window.saveDraft === "function") window.saveDraft();
                if (typeof window.renderPositions === "function") window.renderPositions();
            }
        };
        document.querySelectorAll('[data-action="add-position"], #btn-add-position, #btn-add-position-bottom, #btn-mobile-add-pos').forEach((btn) => {
            if (btn.dataset.actionBound === "true") return;
            btn.dataset.actionBound = "true";
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                addPosHandler();
            });
        });

        // Desktop-Dropdowns (Neu-Menü & Export-Menü) umschalten
        const setupDropdown = (btnId, menuId) => {
            const btn = document.getElementById(btnId);
            const menu = document.getElementById(menuId);
            if (!btn || !menu || btn.dataset.dropBound === "true") return;
            btn.dataset.dropBound = "true";
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                menu.classList.toggle("hidden");
            });
            document.addEventListener("click", (e) => {
                if (!menu.contains(e.target) && e.target !== btn) {
                    menu.classList.add("hidden");
                }
            });
        };
        setupDropdown("btn-desktop-new-menu", "desktop-new-dropdown");
        setupDropdown("btn-desktop-export-menu", "desktop-export-dropdown");
        setupDropdown("btn-mobile-more-menu", "mobile-more-dropdown");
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

        // 2. Event-Listener registrieren (falls in ui.js / export.js / media.js vorhanden)
        if (typeof window.bindEvents === "function") window.bindEvents();
        if (typeof window.initUI === "function") window.initUI();
        if (typeof window.initSignaturePads === "function") window.initSignaturePads();
        if (typeof window.initMediaEvents === "function") window.initMediaEvents();
        if (typeof window.initExportEvents === "function") window.initExportEvents();
        attachHistoryListListener();
        attachDialogButtonListeners();
        attachActionButtonListeners();

        // 3. Zuerst vorhandene lokale Daten sofort anzeigen
        refreshUI();

        // 4. Cloud-Daten nach erfolgreichem Login abrufen und UI aktualisieren
        await syncFromCloud();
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
