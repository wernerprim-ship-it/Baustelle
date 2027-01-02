/* ==========================================================================
   app.js – Hauptsteuerung für Digitaler Leistungsnachweis
   Schreinerei Edwin Felten
   Vollständige, berichtigte Version inkl. Klick-Handler für
   Stammdaten-Listen (#md-project-list & #md-customer-list).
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
     * Aktualisiert die Oberfläche mit den echten Funktionen aus storage.js / ui.js / media.js.
     */
    function refreshUI() {
        if (typeof window.renderDatalists === "function") window.renderDatalists();
        if (typeof window.renderMasterDataUI === "function") window.renderMasterDataUI();
        if (typeof window.renderCompanyBranding === "function") window.renderCompanyBranding();
        if (typeof window.renderHeaderFields === "function") window.renderHeaderFields();
        if (typeof window.renderBillingFields === "function") window.renderBillingFields();
        if (typeof window.renderQuickTaskChips === "function") window.renderQuickTaskChips();
        if (typeof window.renderQuickMaterialChips === "function") window.renderQuickMaterialChips();
        if (typeof window.applyViewMode === "function") window.applyViewMode();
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
     * Hilfsfunktion für sicheres, doppel-freies Event-Binding.
     */
    function bind(id, event, handler) {
        const el = document.getElementById(id);
        if (!el) return;
        const key = `bound_${event}`;
        if (el.dataset[key] === "true") return;
        el.dataset[key] = "true";
        el.addEventListener(event, handler);
    }

    /**
     * Verbindet die Buttons für Archiv, Stammdaten und Ausgabe-Center
     * sowie Dropdown-Menüs.
     */
    function attachDialogButtonListeners() {
        // Archiv (Desktop & Mobil)
        bind("btn-open-history", "click", (e) => { e.preventDefault(); window.openHistoryDrawer?.(); });
        bind("btn-mobile-top-history", "click", (e) => { e.preventDefault(); window.openHistoryDrawer?.(); });
        bind("close-history-btn", "click", (e) => { e.preventDefault(); window.closeHistoryDrawer?.(); });
        bind("close-history-footer-btn", "click", (e) => { e.preventDefault(); window.closeHistoryDrawer?.(); });
        bind("history-backdrop", "click", () => window.closeHistoryDrawer?.());

        // Stammdaten (Desktop & Mobil)
        bind("btn-open-masterdata", "click", (e) => { e.preventDefault(); window.openMasterDataDrawer?.("customers"); });
        bind("btn-quick-open-customers", "click", (e) => { e.preventDefault(); window.openMasterDataDrawer?.("customers"); });
        bind("btn-mobile-pick-customer", "click", (e) => { e.preventDefault(); window.openMasterDataDrawer?.("customers"); });
        bind("close-masterdata-btn", "click", (e) => { e.preventDefault(); window.closeMasterDataDrawer?.(); });
        bind("close-masterdata-footer-btn", "click", (e) => { e.preventDefault(); window.closeMasterDataDrawer?.(); });
        bind("masterdata-backdrop", "click", () => window.closeMasterDataDrawer?.());

        // Ausgabe-Center (Desktop & Mobil)
        bind("btn-desktop-open-output-hub", "click", (e) => { e.preventDefault(); window.openOutputHubModal?.(); });
        bind("btn-mobile-output-hub", "click", (e) => { e.preventDefault(); window.openOutputHubModal?.(); });
        bind("close-output-hub-btn", "click", (e) => { e.preventDefault(); window.closeOutputHubModal?.(); });
        bind("cancel-output-hub-btn", "click", (e) => { e.preventDefault(); window.closeOutputHubModal?.(); });

        // Lightbox schließen
        bind("close-lightbox-btn", "click", (e) => { e.preventDefault(); window.closeLightbox?.(); });
        bind("photo-lightbox-modal", "click", (e) => {
            if (e.target.id === "photo-lightbox-modal") window.closeLightbox?.();
        });

        // Dropdown-Menüs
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
     * Verbindet Hauptaktionen, Exporte, Positionen und Kopfdaten-Felder.
     */
    function attachActionButtonListeners() {
        // Speichern, Neu & Folgetag
        bind("btn-save-report", "click", (e) => { e.preventDefault(); window.saveCurrentReport?.(); });
        bind("btn-mobile-save", "click", (e) => { e.preventDefault(); window.saveCurrentReport?.(); });
        bind("btn-new-report", "click", (e) => { e.preventDefault(); window.startNewReport?.(); });
        bind("btn-mobile-new-report", "click", (e) => { e.preventDefault(); window.startNewReport?.(); });
        bind("btn-next-day-report", "click", (e) => { e.preventDefault(); window.startNextDayReport?.(); });
        bind("btn-mobile-next-day", "click", (e) => { e.preventDefault(); window.startNextDayReport?.(); });

        // Exporte & Drucken
        bind("hub-btn-word", "click", (e) => { e.preventDefault(); window.exportToWord?.(); });
        bind("btn-export-word", "click", (e) => { e.preventDefault(); window.exportToWord?.(); });
        bind("hub-btn-excel", "click", (e) => { e.preventDefault(); window.exportToExcel?.(); });
        bind("btn-export-excel", "click", (e) => { e.preventDefault(); window.exportToExcel?.(); });
        const doPrint = (e) => {
            e.preventDefault();
            if (typeof window.prepareAndPrint === "function") window.prepareAndPrint();
            else if (typeof window.printReport === "function") window.printReport();
            else window.print();
        };
        bind("hub-btn-print", "click", doPrint);
        bind("btn-print", "click", doPrint);

        // Positionen hinzufügen (echte Funktion addNewPosition aus ui.js)
        document.querySelectorAll('[data-action="add-position"], #btn-add-position, #btn-add-position-bottom, #btn-mobile-add-pos').forEach((btn) => {
            if (btn.dataset.actionBound === "true") return;
            btn.dataset.actionBound = "true";
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                if (typeof window.addNewPosition === "function") {
                    window.addNewPosition();
                }
            });
        });

        // Positionen: Eingabe, Klick & Spracheingabe
        const tableBody = document.getElementById("positions-table-body");
        const cardsWrapper = document.getElementById("view-cards-wrapper");
        [tableBody, cardsWrapper].forEach((container) => {
            if (!container || container.dataset.posBound === "true") return;
            container.dataset.posBound = "true";
            container.addEventListener("input", (e) => window.handlePositionInput?.(e));
            container.addEventListener("change", (e) => window.handlePositionInput?.(e));
            container.addEventListener("click", (e) => {
                const speechBtn = e.target.closest(".speech-btn");
                if (speechBtn) {
                    const idx = parseInt(speechBtn.dataset.speechIndex, 10);
                    const field = speechBtn.dataset.speechField;
                    if (!isNaN(idx) && field) window.startSpeechForField?.(idx, field, speechBtn);
                    return;
                }
                window.handlePositionClick?.(e);
            });
        });

        // Ansicht umschalten (Karten / Tabelle)
        bind("btn-view-cards", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.viewMode = "cards";
            window.applyViewMode?.();
            window.updateAllCardsToggleButton?.();
        });
        bind("btn-view-table", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.viewMode = "table";
            window.applyViewMode?.();
            window.updateAllCardsToggleButton?.();
        });

        // Alle Karten auf/zu & Schnell-Chips
        bind("btn-toggle-all-cards", "click", () => {
            if (typeof collapsedPositionIds === "undefined" || typeof currentReport === "undefined") return;
            const allCollapsed = currentReport.positionen.every((p) => collapsedPositionIds.has(p.id));
            if (allCollapsed) collapsedPositionIds.clear();
            else currentReport.positionen.forEach((p) => collapsedPositionIds.add(p.id));
            window.renderPositions?.();
        });
        bind("btn-toggle-quick-chips", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.quickChipsCollapsed = !uiPrefs.quickChipsCollapsed;
            window.applyQuickChipsCollapseState?.();
        });
        bind("btn-toggle-header", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.headerCollapsed = !uiPrefs.headerCollapsed;
            window.applyHeaderCollapseState?.();
        });
        bind("btn-toggle-photos", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.photosCollapsed = !uiPrefs.photosCollapsed;
            window.applyPhotosCollapseState?.();
        });
        bind("btn-toggle-signatures", "click", () => {
            if (typeof uiPrefs !== "undefined") uiPrefs.signaturesCollapsed = !uiPrefs.signaturesCollapsed;
            window.applySignaturesCollapseState?.();
        });

        // Schnell-Chips für Tätigkeiten & Material
        const taskChips = document.getElementById("quick-task-chips");
        if (taskChips && taskChips.dataset.bound !== "true") {
            taskChips.dataset.bound = "true";
            taskChips.addEventListener("click", (e) => {
                const btn = e.target.closest("[data-quick-task]");
                if (!btn || typeof currentReport === "undefined") return;
                const pos = currentReport.positionen[typeof activePositionIndex !== "undefined" ? activePositionIndex : 0];
                if (!pos) return;
                const txt = btn.dataset.quickTask;
                pos.taetigkeit = pos.taetigkeit ? `${pos.taetigkeit}, ${txt}` : txt;
                window.saveDraft?.();
                window.renderPositions?.();
            });
        }
        const matChips = document.getElementById("quick-material-chips");
        if (matChips && matChips.dataset.bound !== "true") {
            matChips.dataset.bound = "true";
            matChips.addEventListener("click", (e) => {
                const btn = e.target.closest("[data-quick-material]");
                if (!btn || typeof currentReport === "undefined") return;
                const pos = currentReport.positionen[typeof activePositionIndex !== "undefined" ? activePositionIndex : 0];
                if (!pos) return;
                const txt = btn.dataset.quickMaterial;
                pos.material = pos.material ? `${pos.material}, ${txt}` : txt;
                window.saveDraft?.();
                window.renderPositions?.();
            });
        }

        // Kopfdaten (Kunde, Adresse, Projekt, Datum)
        bind("input-kunde", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            currentReport.kunde = e.target.value;
            window.syncHeaderPrintMirrors?.();
            window.saveDraft?.();
        });
        bind("input-kunde", "change", (e) => window.tryAutoFillFromCustomer?.(e.target.value));
        bind("input-projekt", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            currentReport.projekt = e.target.value;
            window.syncHeaderPrintMirrors?.();
            window.saveDraft?.();
        });
        bind("input-projekt", "change", (e) => window.tryAutoFillFromProject?.(e.target.value));
        bind("input-adresse", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            currentReport.adresse = e.target.value;
            window.autoResizeField?.(e.target);
            window.syncHeaderPrintMirrors?.();
            window.saveDraft?.();
        });
        bind("input-datum", "change", (e) => {
            if (typeof currentReport === "undefined") return;
            currentReport.datum = e.target.value;
            window.renderHeaderFields?.();
            window.saveDraft?.();
        });
    }

    /**
     * Verbindet alle Felder & Checkboxen für die Kosten- und Preisberechnung.
     */
    function attachBillingListeners() {
        // 1. Checkbox "Preise anzeigen" (Hauptansicht & Ausgabe-Center synchronisieren)
        const syncShowPrices = (checked) => {
            if (typeof uiPrefs !== "undefined") {
                uiPrefs.showPrices = Boolean(checked);
                window.saveUiPrefs?.();
            }
            const mainToggle = document.getElementById("toggle-show-prices");
            const hubToggle = document.getElementById("hub-toggle-prices");
            if (mainToggle) mainToggle.checked = Boolean(checked);
            if (hubToggle) hubToggle.checked = Boolean(checked);

            window.renderBillingFields?.();
            window.renderPositions?.();
            window.updateTotals?.();
            window.refreshOutputHubChecklist?.();
        };

        const mainPriceEl = document.getElementById("toggle-show-prices");
        if (mainPriceEl && typeof uiPrefs !== "undefined") {
            mainPriceEl.checked = Boolean(uiPrefs.showPrices);
        }
        bind("toggle-show-prices", "change", (e) => syncShowPrices(e.target.checked));
        bind("hub-toggle-prices", "change", (e) => syncShowPrices(e.target.checked));

        // 2. Checkbox "15-Min. Rundung"
        const roundEl = document.getElementById("toggle-round-15");
        if (roundEl && typeof uiPrefs !== "undefined") {
            roundEl.checked = Boolean(uiPrefs.roundTo15);
        }
        bind("toggle-round-15", "change", (e) => {
            if (typeof uiPrefs !== "undefined") {
                uiPrefs.roundTo15 = Boolean(e.target.checked);
                window.saveUiPrefs?.();
            }
            window.renderPositions?.();
            window.updateTotals?.();
        });

        // 3. Anfahrt (€ netto)
        bind("input-bill-travel", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            if (!currentReport.billing) currentReport.billing = {};
            const val = parseFloat(String(e.target.value).replace(",", ".")) || 0;
            currentReport.billing.travelCost = val;
            window.updateTotals?.();
            window.saveDraft?.();
        });

        // 4. Kilometer (berechnet automatisch Anfahrt = km * km-Satz)
        bind("input-bill-km", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            if (!currentReport.billing) currentReport.billing = {};
            const km = parseFloat(String(e.target.value).replace(",", ".")) || 0;
            currentReport.billing.travelKm = e.target.value;
            const kmRate = Number(masterData?.billing?.kmRate ?? 0.5);
            const calcTravel = Math.round(km * kmRate * 100) / 100;
            currentReport.billing.travelCost = calcTravel;
            const travelInp = document.getElementById("input-bill-travel");
            if (travelInp) travelInp.value = calcTravel || "";
            window.updateTotals?.();
            window.saveDraft?.();
        });

        // 5. Materialpauschale / -kosten (€ netto)
        bind("input-bill-material-cost", "input", (e) => {
            if (typeof currentReport === "undefined") return;
            if (!currentReport.billing) currentReport.billing = {};
            const val = parseFloat(String(e.target.value).replace(",", ".")) || 0;
            currentReport.billing.materialCost = val;
            window.updateTotals?.();
            window.saveDraft?.();
        });

        // 6. Formular "Stundensätze speichern" im Stammdaten-Drawer (#form-md-billing)
        bind("form-md-billing", "submit", (e) => {
            e.preventDefault();
            if (typeof masterData === "undefined") return;
            if (!masterData.billing) masterData.billing = {};
            if (!masterData.billing.rates) masterData.billing.rates = {};

            const num = (id, fallback = 0) => {
                const el = document.getElementById(id);
                const parsed = parseFloat(String(el?.value ?? "").replace(",", "."));
                return isNaN(parsed) ? fallback : parsed;
            };

            masterData.billing.rates.meister = num("bill-rate-meister", 65);
            masterData.billing.rates.geselle = num("bill-rate-geselle", 50);
            masterData.billing.rates.azubi1 = num("bill-rate-azubi1", 30);
            masterData.billing.rates.azubi2 = num("bill-rate-azubi2", 35);
            masterData.billing.rates.azubi3 = num("bill-rate-azubi3", 40);
            masterData.billing.rates.azubi = num("bill-rate-azubi", 40);
            masterData.billing.rates.pauschale = num("bill-rate-pauschale", 25);
            masterData.billing.hourlyRate = masterData.billing.rates.geselle;
            masterData.billing.vatRate = num("bill-vat-rate", 19);
            masterData.billing.travelFlat = num("bill-travel-flat", 25);
            masterData.billing.kmRate = num("bill-km-rate", 0.5);

            // MwSt.-Satz direkt auch im aktuellen Beleg aktualisieren
            if (typeof currentReport !== "undefined") {
                if (!currentReport.billing) currentReport.billing = {};
                currentReport.billing.vatRate = masterData.billing.vatRate;
                window.saveDraft?.();
            }

            window.saveMasterData?.();
            window.renderPositions?.();
            window.updateTotals?.();
            window.showToast?.("Stundensätze & MwSt. gespeichert.", "success");
        });
    }

    /**
     * Verbindet Kamera, Galerie, Foto-Grid (Zoom, Tagging, Bildbeschreibung, Löschen)
     * sowie digitale Unterschriften (Canvas & Bearbeiten-Umschalter).
     */
    function attachMediaAndSignatureListeners() {
        const triggerFile = (btnId, inputId) => {
            bind(btnId, "click", (e) => {
                e.preventDefault();
                document.getElementById(inputId)?.click();
            });
        };

        // Kamera & Galerie
        triggerFile("btn-take-photo", "input-photo-camera");
        triggerFile("btn-take-photo-quick", "input-photo-camera");
        triggerFile("btn-add-photo", "input-photo-upload");
        triggerFile("btn-upload-comp-logo", "input-comp-logo");
        triggerFile("btn-trigger-import-backup", "input-backup-file");

        // Datei-Auswahl -> echte Verarbeitung aus ui.js
        bind("input-photo-camera", "change", async (e) => {
            await window.handlePhotoFilesSelected?.(e.target.files);
            e.target.value = "";
        });
        bind("input-photo-upload", "change", async (e) => {
            await window.handlePhotoFilesSelected?.(e.target.files);
            e.target.value = "";
        });

        // JSON-Sicherung einspielen (input-backup-file)
        bind("input-backup-file", "change", async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                if (typeof window.importBackupFromFile === "function") {
                    await window.importBackupFromFile(file);
                } else if (typeof window.handleBackupFileImport === "function") {
                    await window.handleBackupFileImport(file);
                } else if (typeof window.importBackup === "function") {
                    await window.importBackup(file);
                } else {
                    const text = await file.text();
                    const data = JSON.parse(text);
                    if (data.masterData && typeof masterData !== "undefined") {
                        masterData = { ...masterData, ...data.masterData };
                        window.saveMasterData?.();
                    }
                    const incomingReports = Array.isArray(data.reports) ? data.reports : (Array.isArray(data.savedReports) ? data.savedReports : (data.id ? [data] : null));
                    if (incomingReports && typeof savedReports !== "undefined") {
                        const norm = (r) => (typeof window.normalizeReport === "function" ? window.normalizeReport(r) : r);
                        if (data.id && !data.reports && !data.savedReports) {
                            const cleaned = norm(sanitizeForIndexedDB(data));
                            const idx = savedReports.findIndex((r) => r.id === cleaned.id);
                            if (idx >= 0) savedReports[idx] = cleaned;
                            else savedReports.unshift(cleaned);
                            if (typeof currentReport !== "undefined") currentReport = cleaned;
                        } else {
                            savedReports = incomingReports.filter((r) => r && r.id).map(sanitizeForIndexedDB).map(norm);
                        }
                        if (window.idbStore && typeof STORAGE_KEY_REPORTS !== "undefined") {
                            await window.idbStore.set(STORAGE_KEY_REPORTS, savedReports);
                        }
                        window.saveDraft?.();
                    }
                    refreshUI();
                    window.showToast?.("JSON-Sicherung erfolgreich eingespielt.", "success");
                }
            } catch (err) {
                console.error("Backup-Import Fehler:", err);
                window.showToast?.("Fehler beim Einspielen der JSON-Sicherung: " + err.message, "error");
            } finally {
                e.target.value = "";
            }
        });

        // Eigenes Firmenlogo hochladen (input-comp-logo)
        bind("input-comp-logo", "change", (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (typeof window.handleCompanyLogoUpload === "function") {
                window.handleCompanyLogoUpload(file);
            } else {
                const reader = new FileReader();
                reader.onload = () => {
                    if (typeof masterData !== "undefined" && masterData.company) {
                        masterData.company.logoDataUrl = reader.result;
                        window.saveMasterData?.();
                        window.renderCompanyBranding?.();
                        window.renderCompanyForm?.();
                        window.showToast?.("Logo aktualisiert.", "success");
                    }
                };
                reader.readAsDataURL(file);
            }
            e.target.value = "";
        });

        // Alle Fotos herunterladen
        bind("btn-download-all-photos", "click", (e) => {
            e.preventDefault();
            window.downloadAllPhotos?.();
        });

        // Foto-Grid Event-Delegation (Zoom, Löschen, Tags, Beschreibung)
        const photosGrid = document.getElementById("photos-grid");
        if (photosGrid && photosGrid.dataset.bound !== "true") {
            photosGrid.dataset.bound = "true";
            photosGrid.addEventListener("click", (e) => {
                const delBtn = e.target.closest("[data-photo-delete]");
                if (delBtn && typeof currentReport !== "undefined") {
                    const idx = parseInt(delBtn.dataset.photoDelete, 10);
                    if (!isNaN(idx) && currentReport.fotos?.[idx]) {
                        currentReport.fotos.splice(idx, 1);
                        window.saveDraft?.();
                        window.renderPhotos?.();
                    }
                    return;
                }
                const tagBtn = e.target.closest("[data-photo-tag-idx]");
                if (tagBtn && typeof currentReport !== "undefined") {
                    const idx = parseInt(tagBtn.dataset.photoTagIdx, 10);
                    const val = tagBtn.dataset.photoTagVal;
                    if (!isNaN(idx) && currentReport.fotos?.[idx]) {
                        currentReport.fotos[idx].tag = currentReport.fotos[idx].tag === val ? "" : val;
                        window.saveDraft?.();
                        window.renderPhotos?.();
                    }
                    return;
                }
                const zoomImg = e.target.closest("[data-photo-zoom]");
                if (zoomImg) {
                    const idx = parseInt(zoomImg.dataset.photoZoom, 10);
                    if (!isNaN(idx)) window.openLightbox?.(idx);
                }
            });
            photosGrid.addEventListener("input", (e) => {
                const cap = e.target.closest("[data-photo-caption]");
                if (!cap || typeof currentReport === "undefined") return;
                const idx = parseInt(cap.dataset.photoCaption, 10);
                if (!isNaN(idx) && currentReport.fotos?.[idx]) {
                    currentReport.fotos[idx].caption = cap.value;
                    window.autoResizeField?.(cap);
                    const mirror = document.getElementById(`print-caption-text-${idx}`);
                    if (mirror) mirror.textContent = cap.value || "Ohne Beschreibung";
                    window.saveDraft?.();
                }
            });
        }

        // Unterschriften-Pads initialisieren (aus media.js)
        if (typeof window.initSignaturePad === "function") {
            window.initSignaturePad("contractor", "sig-canvas-contractor", "sig-placeholder-contractor");
            window.initSignaturePad("customer", "sig-canvas-customer", "sig-placeholder-customer");
        }

        // Unterschriften Bearbeiten/Löschen/Ort+Datum
        ["contractor", "customer"].forEach((role) => {
            bind(`btn-toggle-sig-${role}`, "click", () => {
                if (typeof signatureEditMode !== "undefined" && typeof window.setSignatureEditMode === "function") {
                    window.setSignatureEditMode(role, !signatureEditMode[role]);
                }
            });
            bind(`btn-clear-sig-${role}`, "click", () => {
                if (typeof signaturePads !== "undefined" && signaturePads[role]) {
                    signaturePads[role].clear();
                }
            });
            bind(`input-sig-place-${role}`, "input", (e) => {
                if (typeof currentReport === "undefined") return;
                if (!currentReport.signatures) currentReport.signatures = {};
                currentReport.signatures[`${role}PlaceDate`] = e.target.value;
                const prt = document.getElementById(`print-sig-place-${role}`);
                if (prt) prt.textContent = e.target.value;
                window.saveDraft?.();
            });
        });

        window.addEventListener("resize", () => {
            if (typeof signaturePads !== "undefined") {
                signaturePads.contractor?.handleViewportResize?.();
                signaturePads.customer?.handleViewportResize?.();
            }
        });
    }

    /**
     * Verbindet Stammdaten-Tabs, Suche, Archiv-Filter sowie
     * die Klick-Handler für Kunden- (#md-customer-list) und Projekt-Liste (#md-project-list).
     */
    function attachDrawerInternalListeners() {
        document.querySelectorAll(".md-tab-btn").forEach((btn) => {
            if (btn.dataset.tabBound === "true") return;
            btn.dataset.tabBound = "true";
            btn.addEventListener("click", () => {
                window.switchMasterDataTab?.(btn.dataset.mdTab);
            });
        });

        bind("history-search", "input", (e) => window.renderHistoryList?.(e.target.value));
        document.querySelectorAll("#history-filter-chips .hist-filter-chip").forEach((chip) => {
            if (chip.dataset.filterBound === "true") return;
            chip.dataset.filterBound = "true";
            chip.addEventListener("click", () => {
                if (typeof activeHistoryFilter !== "undefined") activeHistoryFilter = chip.dataset.histFilter;
                window.renderHistoryList?.(document.getElementById("history-search")?.value || "");
            });
        });

        bind("md-cust-search", "input", (e) => window.renderCustomerMasterList?.(e.target.value));
        bind("md-proj-search", "input", (e) => window.renderProjectMasterList?.(e.target.value));

        // -----------------------------------------------------------------
        // PROJEKT-LISTE: KLICK-HANDLER (Übernehmen, Bearbeiten, Löschen)
        // -----------------------------------------------------------------
        const projListEl = document.getElementById("md-project-list");
        if (projListEl && projListEl.dataset.projBound !== "true") {
            projListEl.dataset.projBound = "true";
            projListEl.addEventListener("click", async (e) => {
                const btn = e.target.closest("[data-md-proj-action]");
                if (!btn) return;

                const action = btn.dataset.mdProjAction;
                const id = btn.dataset.id;
                if (!id || typeof masterData === "undefined") return;

                const proj = masterData.projects.find((p) => p.id === id);
                if (!proj) return;

                if (action === "use") {
                    currentReport.projekt = proj.name || "";
                    if (proj.customerName) currentReport.kunde = proj.customerName;
                    if (proj.address) currentReport.adresse = proj.address;
                    if (currentReport.signatures && typeof window.buildDefaultSignaturePlaceDate === "function") {
                        currentReport.signatures.customerPlaceDate = window.buildDefaultSignaturePlaceDate("customer", currentReport);
                        window.renderSignatures?.();
                    }
                    await window.saveDraft?.();
                    window.renderHeaderFields?.();
                    window.closeMasterDataDrawer?.();
                    window.showToast?.(`Projekt „${proj.name}“ übernommen.`, "success");
                } else if (action === "edit") {
                    document.getElementById("md-proj-id").value = proj.id;
                    document.getElementById("md-proj-name").value = proj.name || "";
                    document.getElementById("md-proj-customer").value = proj.customerName || "";
                    const addrEl = document.getElementById("md-proj-address");
                    if (addrEl) {
                        addrEl.value = proj.address || "";
                        window.autoResizeField?.(addrEl);
                        addrEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    }
                    const titleEl = document.getElementById("md-proj-form-title");
                    if (titleEl) titleEl.textContent = "Projekt bearbeiten";
                    const submitLbl = document.getElementById("md-proj-submit-label");
                    if (submitLbl) submitLbl.textContent = "Änderungen speichern";
                    document.getElementById("btn-md-proj-cancel-edit")?.classList.remove("hidden");
                } else if (action === "delete") {
                    const ok = typeof window.showConfirmDialog === "function"
                        ? await window.showConfirmDialog({
                            title: "Projekt löschen?",
                            message: `Das Projekt „${proj.name}“ wird dauerhaft aus dem Stamm entfernt.`,
                            confirmText: "Löschen"
                        })
                        : confirm(`Das Projekt „${proj.name}“ wirklich löschen?`);
                    if (!ok) return;

                    masterData.projects = masterData.projects.filter((p) => p.id !== id);
                    window.saveMasterData?.();
                    window.renderMasterDataUI?.();
                    window.renderDatalists?.();
                    window.showToast?.(`Projekt „${proj.name}“ gelöscht.`, "info");
                }
            });
        }

        // -----------------------------------------------------------------
        // KUNDEN-LISTE: KLICK-HANDLER (Übernehmen, Bearbeiten, Löschen)
        // -----------------------------------------------------------------
        const custListEl = document.getElementById("md-customer-list");
        if (custListEl && custListEl.dataset.custBound !== "true") {
            custListEl.dataset.custBound = "true";
            custListEl.addEventListener("click", async (e) => {
                const btn = e.target.closest("[data-md-cust-action]");
                if (!btn) return;

                const action = btn.dataset.mdCustAction;
                const id = btn.dataset.id;
                if (!id || typeof masterData === "undefined") return;

                const cust = masterData.customers.find((c) => c.id === id);
                if (!cust) return;

                if (action === "use") {
                    currentReport.kunde = cust.name || "";
                    if (cust.address) currentReport.adresse = cust.address;
                    if (cust.defaultProject) currentReport.projekt = cust.defaultProject;
                    if (cust.hourlyRate !== undefined && cust.hourlyRate !== "" && !isNaN(Number(cust.hourlyRate))) {
                        if (!currentReport.billing) currentReport.billing = {};
                        currentReport.billing.hourlyRate = Number(cust.hourlyRate);
                        window.renderBillingFields?.();
                        window.updateTotals?.();
                    }
                    if (currentReport.signatures && typeof window.buildDefaultSignaturePlaceDate === "function") {
                        currentReport.signatures.customerPlaceDate = window.buildDefaultSignaturePlaceDate("customer", currentReport);
                        window.renderSignatures?.();
                    }
                    await window.saveDraft?.();
                    window.renderHeaderFields?.();
                    window.closeMasterDataDrawer?.();
                    window.showToast?.(`Kunde „${cust.name}“ übernommen.`, "success");
                } else if (action === "edit") {
                    document.getElementById("md-cust-id").value = cust.id;
                    document.getElementById("md-cust-name").value = cust.name || "";
                    document.getElementById("md-cust-default-proj").value = cust.defaultProject || "";
                    const addrEl = document.getElementById("md-cust-address");
                    if (addrEl) {
                        addrEl.value = cust.address || "";
                        window.autoResizeField?.(addrEl);
                        addrEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    }
                    document.getElementById("md-cust-rate").value = cust.hourlyRate !== undefined ? cust.hourlyRate : "";
                    document.getElementById("md-cust-note").value = cust.note || "";
                    const titleEl = document.getElementById("md-cust-form-title");
                    if (titleEl) titleEl.textContent = "Kunden bearbeiten";
                    const submitLbl = document.getElementById("md-cust-submit-label");
                    if (submitLbl) submitLbl.textContent = "Änderungen speichern";
                    document.getElementById("btn-md-cust-cancel-edit")?.classList.remove("hidden");
                } else if (action === "delete") {
                    const ok = typeof window.showConfirmDialog === "function"
                        ? await window.showConfirmDialog({
                            title: "Kunde löschen?",
                            message: `Der Kunde „${cust.name}“ wird dauerhaft aus dem Stamm entfernt.`,
                            confirmText: "Löschen"
                        })
                        : confirm(`Den Kunden „${cust.name}“ wirklich löschen?`);
                    if (!ok) return;

                    masterData.customers = masterData.customers.filter((c) => c.id !== id);
                    window.saveMasterData?.();
                    window.renderMasterDataUI?.();
                    window.renderDatalists?.();
                    window.showToast?.(`Kunde „${cust.name}“ gelöscht.`, "info");
                }
            });
        }

        // Fehlende Dialog-, Mobil-, Export-, Backup- & Stammdaten-Buttons
        bind("btn-mobile-top-new", "click", (e) => { e.preventDefault(); window.startNewReport?.(); });
        bind("btn-scroll-top", "click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
        bind("btn-share-report", "click", (e) => { e.preventDefault(); window.openOutputHubModal?.(); });
        bind("btn-export-csv", "click", (e) => { e.preventDefault(); window.exportToCsv?.(); });
        bind("btn-share-download-photos", "click", (e) => { e.preventDefault(); window.downloadAllPhotos?.(); });
        bind("hub-btn-native-share", "click", (e) => { e.preventDefault(); window.shareReportNative?.(); });
        bind("btn-share-whatsapp", "click", (e) => { e.preventDefault(); window.shareViaWhatsApp?.(); });
        bind("btn-share-mail", "click", (e) => { e.preventDefault(); window.shareViaEmail?.(); });
        bind("btn-share-copy", "click", (e) => { e.preventDefault(); window.copyShareText?.(); });
        bind("hub-toggle-preview-btn", "click", () => {
            const p = document.getElementById("hub-share-preview-box");
            if (p) p.classList.toggle("hidden");
        });

        // Unterschrift-Großansicht (Fullscreen-Modal)
        const closeSigFs = () => {
            const m = document.getElementById("sig-fullscreen-modal") || document.getElementById("signature-fullscreen-modal");
            if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
        };
        bind("btn-sig-fs-close", "click", closeSigFs);
        bind("btn-sig-fs-cancel", "click", closeSigFs);
        bind("btn-sig-fs-clear", "click", () => window.clearFullscreenSignature?.());
        bind("btn-sig-fs-apply", "click", () => window.applyFullscreenSignature?.());

        // Stammdaten-Formular & Backup-Buttons
        bind("btn-md-cust-cancel-edit", "click", () => window.resetCustomerForm?.());
        bind("btn-md-proj-cancel-edit", "click", () => window.resetProjectForm?.());
        bind("btn-reset-comp-logo", "click", () => {
            if (typeof masterData !== "undefined" && masterData.company) {
                masterData.company.logoDataUrl = "";
                window.saveMasterData?.();
                window.renderCompanyBranding?.();
                window.renderCompanyForm?.();
            }
        });
        bind("btn-restore-felten-defaults", "click", () => window.restoreFeltenDefaults?.());
        bind("btn-apply-num-to-current", "click", () => window.applyNumberingToCurrentReport?.());
        bind("btn-save-numbering", "click", () => window.saveNumberingSettings?.());
        bind("btn-export-single-report", "click", () => window.exportSingleReportBackup?.());
        bind("btn-export-masterdata-only", "click", () => window.exportMasterDataBackup?.());
        bind("btn-export-full-backup", "click", () => window.exportFullBackup?.());
        bind("btn-apply-travel-flat", "click", () => {
            if (typeof currentReport !== "undefined" && typeof masterData !== "undefined") {
                if (!currentReport.billing) currentReport.billing = {};
                currentReport.billing.travelCost = Number(masterData.billing?.travelFlat ?? 25);
                window.renderBillingFields?.();
                window.updateTotals?.();
                window.saveDraft?.();
                window.showToast?.("Anfahrtspauschale übernommen.", "success");
            }
        });
    }

    /**
     * Verbindet verbleibende Buttons ohne eigene ID (mobiles Menü,
     * Sektions-Sprungmarken, Unterschrift-Großansicht & Zeit-Optionen).
     */
    function attachRemainingUnboundButtons() {
        const byText = (selector, textPart, handler) => {
            document.querySelectorAll(selector).forEach((el) => {
                if (el.dataset.extraBound === "true") return;
                const txt = (el.innerText || el.title || "").trim();
                if (!txt.includes(textPart)) return;
                el.dataset.extraBound = "true";
                el.addEventListener("click", (e) => {
                    e.preventDefault();
                    handler(el, e);
                });
            });
        };

        // Mobiles Drei-Punkte-Menü (#mobile-more-dropdown)
        const mobMenu = "#mobile-more-dropdown button";
        byText(mobMenu, "Folgetag", () => window.startNextDayReport?.());
        byText(mobMenu, "Stammdaten", () => window.openMasterDataDrawer?.("customers"));
        byText(mobMenu, "Word", () => window.exportToWord?.());
        byText(mobMenu, "Excel", () => window.exportToExcel?.());
        byText(mobMenu, "Teilen", () => window.openOutputHubModal?.());
        byText(mobMenu, "Drucken", () => (typeof window.prepareAndPrint === "function" ? window.prepareAndPrint() : (typeof window.printReport === "function" ? window.printReport() : window.print())));
        byText(mobMenu, "Ausgabe-Center", () => window.openOutputHubModal?.());

        // Großansicht zum Unterschreiben öffnen
        byText("button", "Großansicht zum Unterschreiben", (el) => {
            const modal = document.getElementById("sig-fullscreen-modal") || document.getElementById("signature-fullscreen-modal");
            if (modal) {
                modal.classList.remove("hidden");
                modal.classList.add("flex");
            } else if (typeof window.openFullscreenSignature === "function") {
                const role = el.closest("#sig-box-customer, [data-sig-role='customer']") ? "customer" : "contractor";
                window.openFullscreenSignature(role);
            }
        });

        // Ausgabe-Center Zeit-Optionen (exakt abgestimmt auf export.js: uiPrefs.wordTimeMode)
        document.querySelectorAll('#hub-time-mode-group .hub-time-btn, [data-hub-time-mode]').forEach((btn) => {
            if (btn.dataset.timeOptBound === "true") return;
            btn.dataset.timeOptBound = "true";
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                const mode = btn.dataset.hubTimeMode || "full";

                if (typeof uiPrefs !== "undefined") {
                    uiPrefs.wordTimeMode = mode;
                    window.saveUiPrefs?.();
                }

                // Button-Optik & Checkliste über export.js aktualisieren
                window.refreshOutputHubChecklist?.();
                window.renderPositions?.();
            });
        });

        // Stammdaten-Formulare & Listen-Aktionen (Kunden, Projekte, Firma, Stundensätze)
        const mdDrawer = document.getElementById("masterdata-drawer") || document.body;
        if (mdDrawer && mdDrawer.dataset.mdFormBound !== "true") {
            mdDrawer.dataset.mdFormBound = "true";
            mdDrawer.addEventListener("click", (e) => {
                const btn = e.target.closest("button");
                if (!btn) return;
                const txt = (btn.innerText || "").trim();

                if ((txt === "Kunde speichern" || txt === "Änderungen speichern") && btn.closest("#form-md-customer") && typeof window.saveCustomerFromForm === "function") {
                    e.preventDefault(); window.saveCustomerFromForm();
                } else if ((txt === "Projekt speichern" || txt === "Änderungen speichern") && btn.closest("#form-md-project") && typeof window.saveProjectFromForm === "function") {
                    e.preventDefault(); window.saveProjectFromForm();
                } else if (txt === "Firmendaten speichern" && typeof window.saveCompanyFromForm === "function") {
                    e.preventDefault(); window.saveCompanyFromForm();
                } else if (txt === "Sätze speichern" && typeof window.saveBillingFromForm === "function") {
                    e.preventDefault(); window.saveBillingFromForm();
                }
            });
        }

        // Sektions-Navigation (1 Auftrag, 2 Pos., 3 Unterschrift, 4 Fotos)
        const scrollToSec = (ids) => {
            for (const id of ids) {
                const target = document.getElementById(id);
                if (target) {
                    target.scrollIntoView({ behavior: "smooth", block: "start" });
                    break;
                }
            }
        };
        byText("button", "Auftrag", () => scrollToSec(["section-header", "header-collapsible-body"]));

        // Letzte 5 Lücken aus dem HTML-Abgleich
        bind("btn-header-logo-click", "click", (e) => {
            e.preventDefault();
            window.openMasterDataDrawer?.("company");
        });
        bind("cloud-sync-badge", "click", (e) => {
            e.preventDefault();
            syncFromCloud();
        });
        byText("button", "Positionen", () => scrollToSec(["section-positions", "view-cards-wrapper", "view-table-wrapper"]));
        byText("button", "Hilfe", () => {
            const modal = document.getElementById("help-modal") || document.getElementById("hilfe-modal");
            if (modal) {
                modal.classList.remove("hidden");
                modal.classList.add("flex");
            } else if (typeof window.openHelpModal === "function") {
                window.openHelpModal();
            } else {
                window.showToast?.("Hilfe & Anleitung findest du in den jeweiligen Sektionen über die Info-Symbole.", "info");
            }
        });
        byText("button", "Diktieren", (btn) => {
            if (btn.closest("#positions-table-body, #view-cards-wrapper")) return;
            const targetInput = document.getElementById("input-adresse") || document.getElementById("input-projekt");
            if (typeof window.startSpeechForElement === "function" && targetInput) {
                window.startSpeechForElement(targetInput, btn);
            } else if (typeof window.startSpeechForField === "function") {
                window.startSpeechForField(0, "taetigkeit", btn);
            }
        });

        byText("button", "Pos.", () => scrollToSec(["section-positions", "view-cards-wrapper", "view-table-wrapper"]));
        byText("button", "Unterschr", () => scrollToSec(["section-signatures", "signatures-collapsible-body"]));
        byText("button", "Fotos", () => scrollToSec(["section-photos", "photos-collapsible-body"]));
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
            if (typeof Cloud.waitForAuth === "function") {
                const user = await Cloud.waitForAuth();
                if (!user) {
                    console.warn("syncFromCloud: Kein Benutzer angemeldet – Abbruch.");
                    return;
                }
            }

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

            if (typeof Cloud.fetchReports === "function") {
                const cloudReports = await Cloud.fetchReports();
                if (Array.isArray(cloudReports) && cloudReports.length > 0) {
                    const norm = (r) => (typeof window.normalizeReport === "function" ? window.normalizeReport(r) : r);
                    const cleanedReports = cloudReports
                        .filter((r) => r && r.id)
                        .map(sanitizeForIndexedDB)
                        .map(norm);

                    if (typeof savedReports !== "undefined") {
                        savedReports = cleanedReports;
                    } else {
                        window.savedReports = cleanedReports;
                    }

                    if (window.idbStore && typeof STORAGE_KEY_REPORTS !== "undefined") {
                        await window.idbStore.set(STORAGE_KEY_REPORTS, cleanedReports);
                    }

                    console.log(`syncFromCloud: ${cleanedReports.length} Leistungsnachweise in savedReports & IndexedDB gespeichert.`);
                }
            }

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

        if (typeof window.loadAllStorage === "function") {
            try {
                await window.loadAllStorage();
            } catch (err) {
                console.warn("App: loadAllStorage Warnung:", err);
            }
        }

        attachDialogButtonListeners();
        attachActionButtonListeners();
        attachBillingListeners();
        attachMediaAndSignatureListeners();
        attachDrawerInternalListeners();
        attachRemainingUnboundButtons();

        refreshUI();
        await syncFromCloud();
    }

    window.App = window.App || {};
    window.App.init = initApp;
    window.App.syncFromCloud = syncFromCloud;
    window.App.refreshUI = refreshUI;
    window.App.sanitizeForIndexedDB = sanitizeForIndexedDB;

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initApp);
    } else {
        initApp();
    }
})();
