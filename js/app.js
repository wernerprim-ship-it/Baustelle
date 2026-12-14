'use strict';

// =========================================================================
// HAUPTSTEUERUNG, EVENT-LISTENER, CLOUD-BRIDGE & INITIALISIERUNG
// =========================================================================
function bindEvents() {
  document.addEventListener('input', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('auto-grow')) {
      autoResizeField(e.target);
    }
  });

  elKunde.addEventListener('input', (e) => {
    currentReport.kunde = e.target.value;
    syncHeaderPrintMirrors();
    saveDraft();
    applyHeaderCollapseState();
    renderDatalists();
  });
  elKunde.addEventListener('change', (e) => tryAutoFillFromCustomer(e.target.value));

  elAdresse.addEventListener('input', (e) => {
    currentReport.adresse = e.target.value;
    autoResizeField(elAdresse);
    if (currentReport.signatures) {
      currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
      renderSignatures();
    }
    syncHeaderPrintMirrors();
    saveDraft();
  });

  elProjekt.addEventListener('input', (e) => {
    currentReport.projekt = e.target.value;
    syncHeaderPrintMirrors();
    saveDraft();
    applyHeaderCollapseState();
  });
  elProjekt.addEventListener('change', (e) => tryAutoFillFromProject(e.target.value));

  const handleDateUpdate = (e) => {
    currentReport.datum = e.target.value;
    const gDate = formatDateGerman(e.target.value);
    elDisplayGermanDate.textContent = gDate;
    elPrintDateDisplay.textContent = gDate;
    const printPhotoDate = document.getElementById('print-photo-doc-date');
    if (printPhotoDate) printPhotoDate.textContent = gDate;
    if (currentReport.signatures) {
      currentReport.signatures.contractorPlaceDate = buildDefaultSignaturePlaceDate('contractor', currentReport);
      currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
      renderSignatures();
    }
    syncHeaderPrintMirrors();
    saveDraft();
  };
  elDatum.addEventListener('input', handleDateUpdate);
  elDatum.addEventListener('change', handleDateUpdate);

  const headerToggleBar = document.getElementById('header-toggle-bar');
  headerToggleBar.addEventListener('click', (e) => {
    if (e.target.closest('#btn-quick-open-customers')) return;
    uiPrefs.headerCollapsed = !uiPrefs.headerCollapsed;
    savePrefs();
    applyHeaderCollapseState();
  });

  document.querySelectorAll('[data-jump-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.jumpSection;
      const targetEl = document.getElementById(targetId);
      if (!targetEl) return;
      if (targetId === 'section-order' && uiPrefs.headerCollapsed) {
        uiPrefs.headerCollapsed = false;
        savePrefs();
        applyHeaderCollapseState();
      } else if (targetId === 'section-signatures' && uiPrefs.signaturesCollapsed) {
        uiPrefs.signaturesCollapsed = false;
        savePrefs();
        applySignaturesCollapseState();
      } else if (targetId === 'section-photos' && uiPrefs.photosCollapsed) {
        uiPrefs.photosCollapsed = false;
        savePrefs();
        applyPhotosCollapseState();
      }
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  const btnToggleQuickChips = document.getElementById('btn-toggle-quick-chips');
  if (btnToggleQuickChips) {
    btnToggleQuickChips.addEventListener('click', () => {
      uiPrefs.quickChipsCollapsed = !uiPrefs.quickChipsCollapsed;
      savePrefs();
      applyQuickChipsCollapseState();
    });
  }

  const btnToggleAllCards = document.getElementById('btn-toggle-all-cards');
  if (btnToggleAllCards) {
    btnToggleAllCards.addEventListener('click', () => {
      if (currentReport.positionen.length === 0) return;
      const allCollapsed = currentReport.positionen.every((p) => collapsedPositionIds.has(p.id));
      if (allCollapsed) {
        collapsedPositionIds.clear();
      } else {
        currentReport.positionen.forEach((p) => collapsedPositionIds.add(p.id));
      }
      renderPositions();
    });
  }

  const sigToggleBar = document.getElementById('signatures-toggle-bar');
  if (sigToggleBar) {
    sigToggleBar.addEventListener('click', () => {
      uiPrefs.signaturesCollapsed = !uiPrefs.signaturesCollapsed;
      savePrefs();
      applySignaturesCollapseState();
    });
  }

  const photosToggleBar = document.getElementById('photos-toggle-bar');
  if (photosToggleBar) {
    photosToggleBar.addEventListener('click', (e) => {
      if (e.target.closest('#btn-take-photo-quick')) return;
      uiPrefs.photosCollapsed = !uiPrefs.photosCollapsed;
      savePrefs();
      applyPhotosCollapseState();
    });
  }

  const btnTakePhotoQuick = document.getElementById('btn-take-photo-quick');
  if (btnTakePhotoQuick) {
    btnTakePhotoQuick.addEventListener('click', (e) => {
      e.stopPropagation();
      if (uiPrefs.photosCollapsed) {
        uiPrefs.photosCollapsed = false;
        savePrefs();
        applyPhotosCollapseState();
      }
      document.getElementById('input-photo-camera')?.click();
    });
  }

  document.getElementById('btn-quick-open-customers').addEventListener('click', (e) => {
    e.stopPropagation();
    openMasterDataDrawer('customers');
  });

  const mobilePickCustBtn = document.getElementById('btn-mobile-pick-customer');
  if (mobilePickCustBtn) {
    mobilePickCustBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openMasterDataDrawer('customers');
    });
  }

  document.getElementById('btn-open-masterdata').addEventListener('click', () => openMasterDataDrawer('customers'));
  document.getElementById('btn-header-logo-click').addEventListener('click', () => openMasterDataDrawer('company'));
  document.getElementById('close-masterdata-btn').addEventListener('click', closeMasterDataDrawer);
  document.getElementById('close-masterdata-footer-btn').addEventListener('click', closeMasterDataDrawer);
  document.getElementById('masterdata-backdrop').addEventListener('click', closeMasterDataDrawer);

  document.querySelectorAll('.md-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchMasterDataTab(btn.dataset.mdTab));
  });

  // Firma & Logo Formular
  document.getElementById('btn-upload-comp-logo').addEventListener('click', () => {
    document.getElementById('input-comp-logo').click();
  });

  document.getElementById('input-comp-logo').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl } = await compressImageFile(file, 360, 0.85, '');
      masterData.company.logoDataUrl = dataUrl;
      saveMasterData();
      renderCompanyForm();
      renderCompanyBranding();
      showToast('Firmenlogo aktualisiert.', 'success');
    } catch (err) {
      showToast('Logo konnte nicht geladen werden.', 'error');
    }
    e.target.value = '';
  });

  document.getElementById('btn-reset-comp-logo').addEventListener('click', () => {
    masterData.company.logoDataUrl = '';
    saveMasterData();
    renderCompanyForm();
    renderCompanyBranding();
    showToast('Standard-Signet wiederhergestellt.', 'info');
  });

  document.getElementById('form-md-company').addEventListener('submit', (e) => {
    e.preventDefault();
    masterData.company = {
      ...masterData.company,
      name: document.getElementById('comp-name').value.trim() || DEFAULT_COMPANY_DATA.name,
      street: document.getElementById('comp-street').value.trim(),
      city: document.getElementById('comp-city').value.trim(),
      phone: document.getElementById('comp-phone').value.trim(),
      mobile: document.getElementById('comp-mobile').value.trim(),
      email: document.getElementById('comp-email').value.trim(),
      extra: document.getElementById('comp-extra').value.trim()
    };
    saveMasterData();
    renderCompanyBranding();
    showToast('Firmendaten gespeichert.', 'success');
  });

  document.getElementById('btn-restore-felten-defaults').addEventListener('click', () => {
    const keepLogo = masterData.company?.logoDataUrl || '';
    masterData.company = { ...DEFAULT_COMPANY_DATA, logoDataUrl: keepLogo };
    saveMasterData();
    renderCompanyForm();
    renderCompanyBranding();
    showToast('Standarddaten (Schreinerei Edwin Felten) wiederhergestellt.', 'info');
  });

  document.getElementById('form-md-customer').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('md-cust-id').value;
    const name = document.getElementById('md-cust-name').value.trim();
    const defaultProject = document.getElementById('md-cust-default-proj').value.trim();
    const address = document.getElementById('md-cust-address').value.trim();
    const rateRaw = document.getElementById('md-cust-rate').value;
    const hourlyRate = rateRaw !== '' ? Number(rateRaw) : '';
    const note = document.getElementById('md-cust-note').value.trim();

    if (!name) return;

    if (id) {
      const idx = masterData.customers.findIndex((c) => c.id === id);
      if (idx > -1) {
        masterData.customers[idx] = { id, name, defaultProject, address, hourlyRate, note };
        showToast(`Kunde „${name}“ aktualisiert.`, 'success');
      }
    } else {
      masterData.customers.unshift({
        id: 'cust-' + Date.now().toString(36),
        name,
        defaultProject,
        address,
        hourlyRate,
        note
      });
      showToast(`Kunde „${name}“ angelegt.`, 'success');
    }

    saveMasterData();
    resetCustomerForm();
    renderMasterDataUI();
  });

  document.getElementById('btn-md-cust-cancel-edit').addEventListener('click', resetCustomerForm);
  document.getElementById('md-cust-search').addEventListener('input', (e) => renderCustomerMasterList(e.target.value));

  document.getElementById('md-customer-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-md-cust-action]');
    if (!btn) return;
    const action = btn.dataset.mdCustAction;
    const id = btn.dataset.id;
    const cust = masterData.customers.find((c) => c.id === id);
    if (!cust) return;

    if (action === 'use') {
      currentReport.kunde = cust.name;
      elKunde.value = cust.name;
      if (cust.address) {
        currentReport.adresse = cust.address;
        elAdresse.value = cust.address;
        autoResizeField(elAdresse);
      }
      if (cust.defaultProject) {
        currentReport.projekt = cust.defaultProject;
        elProjekt.value = cust.defaultProject;
      }
      if (cust.hourlyRate !== undefined && cust.hourlyRate !== '' && !isNaN(Number(cust.hourlyRate))) {
        if (!currentReport.billing) currentReport.billing = {};
        currentReport.billing.hourlyRate = Number(cust.hourlyRate);
        renderBillingFields();
        updateTotals();
      }
      if (currentReport.signatures) {
        currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
        renderSignatures();
      }
      syncHeaderPrintMirrors();
      saveDraft();
      applyHeaderCollapseState();
      closeMasterDataDrawer();
      showToast(`Kunde „${cust.name}“ übernommen.`, 'success');
    } else if (action === 'edit') {
      document.getElementById('md-cust-id').value = cust.id;
      document.getElementById('md-cust-name').value = cust.name;
      document.getElementById('md-cust-default-proj').value = cust.defaultProject || '';
      const addrEl = document.getElementById('md-cust-address');
      addrEl.value = cust.address || '';
      autoResizeField(addrEl);
      document.getElementById('md-cust-rate').value = cust.hourlyRate ?? '';
      document.getElementById('md-cust-note').value = cust.note || '';
      document.getElementById('md-cust-form-title').textContent = 'Kunde bearbeiten';
      document.getElementById('md-cust-submit-label').textContent = 'Änderungen speichern';
      document.getElementById('btn-md-cust-cancel-edit').classList.remove('hidden');
    } else if (action === 'delete') {
      const ok = await showConfirmDialog({
        title: `Kunde „${cust.name}“ löschen?`,
        message: 'Der Kunde wird aus den Stammdaten entfernt. Bereits gespeicherte Nachweise bleiben erhalten.',
        confirmText: 'Löschen'
      });
      if (!ok) return;
      masterData.customers = masterData.customers.filter((c) => c.id !== id);
      saveMasterData();
      renderMasterDataUI();
      showToast('Kunde entfernt.', 'info');
    }
  });

  document.getElementById('form-md-project').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('md-proj-id').value;
    const name = document.getElementById('md-proj-name').value.trim();
    const customerName = document.getElementById('md-proj-customer').value.trim();
    const address = document.getElementById('md-proj-address').value.trim();

    if (!name) return;

    if (id) {
      const idx = masterData.projects.findIndex((p) => p.id === id);
      if (idx > -1) {
        masterData.projects[idx] = { id, name, customerName, address };
        showToast(`Projekt „${name}“ aktualisiert.`, 'success');
      }
    } else {
      masterData.projects.unshift({
        id: 'proj-' + Date.now().toString(36),
        name,
        customerName,
        address
      });
      showToast(`Projekt „${name}“ angelegt.`, 'success');
    }

    saveMasterData();
    resetProjectForm();
    renderMasterDataUI();
  });

  document.getElementById('btn-md-proj-cancel-edit').addEventListener('click', resetProjectForm);
  document.getElementById('md-proj-search').addEventListener('input', (e) => renderProjectMasterList(e.target.value));

  document.getElementById('md-project-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-md-proj-action]');
    if (!btn) return;
    const action = btn.dataset.mdProjAction;
    const id = btn.dataset.id;
    const proj = masterData.projects.find((p) => p.id === id);
    if (!proj) return;

    if (action === 'use') {
      currentReport.projekt = proj.name;
      elProjekt.value = proj.name;
      if (proj.customerName) {
        currentReport.kunde = proj.customerName;
        elKunde.value = proj.customerName;
      }
      if (proj.address) {
        currentReport.adresse = proj.address;
        elAdresse.value = proj.address;
        autoResizeField(elAdresse);
      } else if (proj.customerName) {
        const cust = masterData.customers.find((c) => c.name.toLowerCase() === proj.customerName.toLowerCase());
        if (cust && cust.address) {
          currentReport.adresse = cust.address;
          elAdresse.value = cust.address;
          autoResizeField(elAdresse);
        }
      }
      if (currentReport.signatures) {
        currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
        renderSignatures();
      }
      syncHeaderPrintMirrors();
      saveDraft();
      applyHeaderCollapseState();
      closeMasterDataDrawer();
      showToast(`Projekt „${proj.name}“ übernommen.`, 'success');
    } else if (action === 'edit') {
      document.getElementById('md-proj-id').value = proj.id;
      document.getElementById('md-proj-name').value = proj.name;
      document.getElementById('md-proj-customer').value = proj.customerName || '';
      const addrEl = document.getElementById('md-proj-address');
      addrEl.value = proj.address || '';
      autoResizeField(addrEl);
      document.getElementById('md-proj-form-title').textContent = 'Projekt bearbeiten';
      document.getElementById('md-proj-submit-label').textContent = 'Änderungen speichern';
      document.getElementById('btn-md-proj-cancel-edit').classList.remove('hidden');
    } else if (action === 'delete') {
      const ok = await showConfirmDialog({
        title: `Projekt „${proj.name}“ löschen?`,
        message: 'Das Projekt wird aus den Stammdaten entfernt.',
        confirmText: 'Löschen'
      });
      if (!ok) return;
      masterData.projects = masterData.projects.filter((p) => p.id !== id);
      saveMasterData();
      renderMasterDataUI();
      showToast('Projekt entfernt.', 'info');
    }
  });

  document.getElementById('num-prefix').addEventListener('input', updateNumberingPreview);
  document.getElementById('num-next').addEventListener('input', updateNumberingPreview);
  document.getElementById('num-pad').addEventListener('change', updateNumberingPreview);

  document.getElementById('btn-save-numbering').addEventListener('click', () => {
    masterData.numbering.prefix = document.getElementById('num-prefix').value;
    masterData.numbering.nextNumber = Math.max(1, parseInt(document.getElementById('num-next').value, 10) || 1);
    masterData.numbering.padLength = parseInt(document.getElementById('num-pad').value, 10) || 3;
    saveMasterData();
    updateNumberingPreview();
    showToast('Belegnummern-Einstellungen gespeichert.', 'success');
  });

  document.getElementById('btn-apply-num-to-current').addEventListener('click', () => {
    masterData.numbering.prefix = document.getElementById('num-prefix').value;
    masterData.numbering.nextNumber = Math.max(1, parseInt(document.getElementById('num-next').value, 10) || 1);
    masterData.numbering.padLength = parseInt(document.getElementById('num-pad').value, 10) || 3;

    const newId = generateNextDocumentId(true);
    currentReport.id = newId;
    saveDraft();
    renderHeaderFields();
    renderNumberingSettings();
    updateArchiveBadge();
    showToast(`Belegnummer „${newId}“ übernommen.`, 'success');
  });

  document.getElementById('btn-export-masterdata-only').addEventListener('click', exportMasterDataBackup);
  document.getElementById('btn-export-full-backup').addEventListener('click', exportFullBackup);

  document.getElementById('btn-trigger-import-backup').addEventListener('click', () => {
    document.getElementById('input-backup-file').click();
  });

  document.getElementById('input-backup-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleBackupFileImport(file);
      e.target.value = '';
    }
  });

  document.getElementById('btn-view-cards').addEventListener('click', () => {
    uiPrefs.viewMode = 'cards';
    savePrefs();
    applyViewMode();
  });

  document.getElementById('btn-view-table').addEventListener('click', () => {
    uiPrefs.viewMode = 'table';
    savePrefs();
    applyViewMode();
  });

  const toggleRound = document.getElementById('toggle-round-15');
  toggleRound.checked = uiPrefs.roundTo15;
  toggleRound.addEventListener('change', (e) => {
    uiPrefs.roundTo15 = e.target.checked;
    savePrefs();
    renderPositions();
    showToast(uiPrefs.roundTo15 ? '15-Minuten-Rundung aktiviert.' : 'Minutengenaue Berechnung aktiv.', 'info');
  });

  // Preise & Kalkulation umschalten
  const togglePrices = document.getElementById('toggle-show-prices');
  togglePrices.checked = uiPrefs.showPrices;
  togglePrices.addEventListener('change', (e) => {
    uiPrefs.showPrices = e.target.checked;
    savePrefs();
    renderBillingFields();
    renderPositions();
    updateTotals();
  });

  // Stammdaten Stundensätze nach Qualifikation speichern
  document.getElementById('form-md-billing').addEventListener('submit', (e) => {
    e.preventDefault();
    const meisterRate = Math.max(0, Number(document.getElementById('bill-rate-meister').value) || 0);
    const geselleRate = Math.max(0, Number(document.getElementById('bill-rate-geselle').value) || 0);
    const azubiRate = Math.max(0, Number(document.getElementById('bill-rate-azubi').value) || 0);
    const pauschaleRate = Math.max(0, Number(document.getElementById('bill-rate-pauschale').value) || 0);
    const vatRate = Number(document.getElementById('bill-vat-rate').value) || 0;
    const travelFlat = Math.max(0, Number(document.getElementById('bill-travel-flat').value) || 0);
    const kmRate = Math.max(0, Number(document.getElementById('bill-km-rate').value) || 0);

    masterData.billing = {
      hourlyRate: geselleRate,
      rates: {
        meister: meisterRate,
        geselle: geselleRate,
        azubi: azubiRate,
        pauschale: pauschaleRate
      },
      vatRate,
      travelFlat,
      kmRate
    };
    saveMasterData();

    if (!currentReport.billing) currentReport.billing = {};
    currentReport.billing.hourlyRate = geselleRate;
    currentReport.billing.vatRate = vatRate;
    saveDraft();
    renderBillingFields();
    renderPositions();
    updateTotals();
    showToast('Stundensätze nach Qualifikation gespeichert.', 'success');
  });

  document.getElementById('input-bill-travel').addEventListener('input', (e) => {
    if (!currentReport.billing) currentReport.billing = {};
    currentReport.billing.travelCost = Number(e.target.value) || 0;
    currentReport.billing.travelKm = '';
    document.getElementById('input-bill-km').value = '';
    saveDraft();
    updateTotals();
  });

  document.getElementById('input-bill-km').addEventListener('input', (e) => {
    const km = Number(e.target.value) || 0;
    const kmRate = Number(masterData.billing?.kmRate ?? 0.50);
    const calcTravel = Number((km * kmRate).toFixed(2));
    if (!currentReport.billing) currentReport.billing = {};
    currentReport.billing.travelKm = km > 0 ? km : '';
    currentReport.billing.travelCost = calcTravel;
    document.getElementById('input-bill-travel').value = calcTravel > 0 ? calcTravel : '';
    saveDraft();
    updateTotals();
  });

  document.getElementById('btn-apply-travel-flat').addEventListener('click', () => {
    const flat = Number(masterData.billing?.travelFlat ?? 25);
    if (!currentReport.billing) currentReport.billing = {};
    currentReport.billing.travelCost = flat;
    currentReport.billing.travelKm = '';
    document.getElementById('input-bill-travel').value = flat;
    document.getElementById('input-bill-km').value = '';
    saveDraft();
    updateTotals();
    showToast(`Anfahrtspauschale (${formatEuro(flat)}) übernommen.`, 'info');
  });

  document.getElementById('input-bill-material-cost').addEventListener('input', (e) => {
    if (!currentReport.billing) currentReport.billing = {};
    currentReport.billing.materialCost = Number(e.target.value) || 0;
    saveDraft();
    updateTotals();
  });

  document.getElementById('quick-task-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-quick-task]');
    if (!chip) return;
    const taskName = chip.dataset.quickTask;

    if (currentReport.positionen.length === 0) {
      const pos = createEmptyPosition('07:30', '12:00');
      pos.taetigkeit = taskName;
      addNewPosition(pos);
      return;
    }

    const targetIdx = Math.min(Math.max(0, activePositionIndex), currentReport.positionen.length - 1);
    const targetPos = currentReport.positionen[targetIdx];
    const currentText = (targetPos.taetigkeit || '').trim();

    if (!currentText) {
      targetPos.taetigkeit = taskName;
    } else if (!currentText.toLowerCase().includes(taskName.toLowerCase())) {
      targetPos.taetigkeit = `${currentText}, ${taskName}`;
    } else {
      showToast(`„${taskName}“ ist in Position ${targetIdx + 1} bereits eingetragen.`, 'info');
      return;
    }

    saveDraft();
    renderPositions();
    showToast(`„${taskName}“ in Pos. ${targetIdx + 1} eingefügt.`, 'info');
  });

  document.getElementById('quick-material-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-quick-material]');
    if (!chip) return;
    const matName = chip.dataset.quickMaterial;

    if (currentReport.positionen.length === 0) {
      const pos = createEmptyPosition('07:30', '12:00');
      pos.material = matName;
      addNewPosition(pos);
      return;
    }

    const targetIdx = Math.min(Math.max(0, activePositionIndex), currentReport.positionen.length - 1);
    const targetPos = currentReport.positionen[targetIdx];
    const currentText = (targetPos.material || '').trim();

    if (!currentText) {
      targetPos.material = matName;
    } else if (!currentText.toLowerCase().includes(matName.toLowerCase())) {
      targetPos.material = `${currentText}, ${matName}`;
    } else {
      showToast(`„${matName}“ ist in Position ${targetIdx + 1} bereits eingetragen.`, 'info');
      return;
    }

    saveDraft();
    renderPositions();
    showToast(`Material „${matName}“ in Pos. ${targetIdx + 1} eingefügt.`, 'info');
  });

  elTableBody.addEventListener('input', handlePositionInput);
  elTableBody.addEventListener('change', handlePositionInput);
  elViewCardsWrapper.addEventListener('input', handlePositionInput);
  elViewCardsWrapper.addEventListener('change', handlePositionInput);
  elTableBody.addEventListener('click', handlePositionClick);
  elViewCardsWrapper.addEventListener('click', handlePositionClick);

  const handleSpeechBtn = (e) => {
    const btn = e.target.closest('.speech-btn');
    if (!btn) return;
    const idx = parseInt(btn.dataset.speechIndex, 10);
    const field = btn.dataset.speechField;
    if (!isNaN(idx) && field) startSpeechForField(idx, field, btn);
  };
  elTableBody.addEventListener('click', handleSpeechBtn);
  elViewCardsWrapper.addEventListener('click', handleSpeechBtn);

  document.getElementById('btn-add-position').addEventListener('click', () => addNewPosition());
  document.getElementById('btn-add-position-bottom').addEventListener('click', () => addNewPosition());
  document.getElementById('btn-mobile-add-pos').addEventListener('click', () => addNewPosition());

  // Unterschriften: Ort, Datum Eingabe, Bearbeiten-Schalter & Löschen-Buttons
  const inpSigPlaceContractor = document.getElementById('input-sig-place-contractor');
  const inpSigPlaceCustomer = document.getElementById('input-sig-place-customer');

  if (inpSigPlaceContractor) {
    inpSigPlaceContractor.addEventListener('input', (e) => {
      if (!currentReport.signatures) currentReport.signatures = {};
      currentReport.signatures.contractorPlaceDate = e.target.value;
      const prt = document.getElementById('print-sig-place-contractor');
      if (prt) prt.textContent = e.target.value;
      saveDraft();
    });
  }

  if (inpSigPlaceCustomer) {
    inpSigPlaceCustomer.addEventListener('input', (e) => {
      if (!currentReport.signatures) currentReport.signatures = {};
      currentReport.signatures.customerPlaceDate = e.target.value;
      const prt = document.getElementById('print-sig-place-customer');
      if (prt) prt.textContent = e.target.value;
      saveDraft();
    });
  }

  document.querySelectorAll('button[data-toggle-sig-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const role = btn.dataset.toggleSigEdit;
      setSignatureEditMode(role, !signatureEditMode[role]);
    });
  });

  document.querySelectorAll('button[data-clear-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const role = btn.dataset.clearSig;
      if (!signatureEditMode[role]) return;
      if (signaturePads[role]) {
        signaturePads[role].clear();
        showToast('Unterschrift gelöscht.', 'info');
      }
    });
  });

  // Foto-Dokumentation Events (inkl. Zeitstempel, GPS & Schnell-Tags)
  const togglePhotoStamp = document.getElementById('toggle-photo-stamp');
  const togglePhotoGps = document.getElementById('toggle-photo-gps');
  if (togglePhotoStamp) {
    togglePhotoStamp.checked = Boolean(uiPrefs.photoStamp);
    togglePhotoStamp.addEventListener('change', (e) => {
      uiPrefs.photoStamp = e.target.checked;
      savePrefs();
      showToast(uiPrefs.photoStamp ? 'Zeitstempel im Foto aktiviert.' : 'Zeitstempel deaktiviert.', 'info');
    });
  }
  if (togglePhotoGps) {
    togglePhotoGps.checked = Boolean(uiPrefs.photoGps);
    togglePhotoGps.addEventListener('change', (e) => {
      uiPrefs.photoGps = e.target.checked;
      savePrefs();
      showToast(uiPrefs.photoGps ? 'GPS-Standort für neue Fotos aktiviert.' : 'GPS-Standort deaktiviert.', 'info');
    });
  }

  const inputCamera = document.getElementById('input-photo-camera');
  const inputUpload = document.getElementById('input-photo-upload');
  const photosGrid = document.getElementById('photos-grid');

  document.getElementById('btn-take-photo').addEventListener('click', () => inputCamera.click());
  document.getElementById('btn-add-photo').addEventListener('click', () => inputUpload.click());

  inputCamera.addEventListener('change', async (e) => {
    await handlePhotoFilesSelected(e.target.files);
    e.target.value = '';
  });

  inputUpload.addEventListener('change', async (e) => {
    await handlePhotoFilesSelected(e.target.files);
    e.target.value = '';
  });

  let photoMetaSyncTimer = null;
  function schedulePhotoMetaCloudSync() {
    if (photoMetaSyncTimer) clearTimeout(photoMetaSyncTimer);
    photoMetaSyncTimer = setTimeout(() => {
      if (window.StundenzettelCloud?.pushReportPhotos && currentReport?.id && Array.isArray(currentReport.fotos)) {
        window.StundenzettelCloud.pushReportPhotos(currentReport.id, currentReport.fotos).then((synced) => {
          if (Array.isArray(synced) && window.StundenzettelApp?.updateLocalPhotoSyncState) {
            window.StundenzettelApp.updateLocalPhotoSyncState(currentReport.id, synced);
          }
        });
      }
    }, 1500);
  }

  photosGrid.addEventListener('input', (e) => {
    const target = e.target;
    if (target.dataset.photoCaption !== undefined) {
      const idx = parseInt(target.dataset.photoCaption, 10);
      if (!isNaN(idx) && currentReport.fotos && currentReport.fotos[idx]) {
        currentReport.fotos[idx].caption = target.value;
        autoResizeField(target);
        const mirror = document.getElementById(`print-caption-text-${idx}`);
        if (mirror) {
          mirror.textContent = target.value.trim() || 'Ohne Beschreibung';
        }
        saveDraft();
        schedulePhotoMetaCloudSync();
      }
    }
  });

  photosGrid.addEventListener('click', async (e) => {
    const tagBtn = e.target.closest('button[data-photo-tag-idx]');
    if (tagBtn) {
      const idx = parseInt(tagBtn.dataset.photoTagIdx, 10);
      const val = tagBtn.dataset.photoTagVal || '';
      if (!isNaN(idx) && currentReport.fotos && currentReport.fotos[idx]) {
        currentReport.fotos[idx].tag = currentReport.fotos[idx].tag === val ? '' : val;
        saveDraft();
        renderPhotos();
        schedulePhotoMetaCloudSync();
      }
      return;
    }

    const delBtn = e.target.closest('button[data-photo-delete]');
    if (delBtn) {
      const idx = parseInt(delBtn.dataset.photoDelete, 10);
      if (!isNaN(idx) && currentReport.fotos && currentReport.fotos[idx]) {
        const ok = await showConfirmDialog({
          title: `Foto ${idx + 1} entfernen?`,
          message: 'Dieses Foto wird aus dem Leistungsnachweis gelöscht.',
          confirmText: 'Entfernen'
        });
        if (!ok) return;
        currentReport.fotos.splice(idx, 1);
        currentReport.cloudPhotoCount = currentReport.fotos.filter((p) => p && p.cloudSynced).length;
        saveDraft();
        renderPhotos();
        showToast('Foto entfernt.', 'info');
        if (window.StundenzettelCloud?.pushReportPhotos && currentReport?.id) {
          window.StundenzettelCloud.pushReportPhotos(currentReport.id, currentReport.fotos).then((synced) => {
            if (Array.isArray(synced) && window.StundenzettelApp?.updateLocalPhotoSyncState) {
              window.StundenzettelApp.updateLocalPhotoSyncState(currentReport.id, synced);
            }
          });
        }
      }
      return;
    }

    const zoomImg = e.target.closest('img[data-photo-zoom]');
    if (zoomImg) {
      const idx = parseInt(zoomImg.dataset.photoZoom, 10);
      if (!isNaN(idx)) openLightbox(idx);
    }
  });

  const btnMobMore = document.getElementById('btn-mobile-more-menu');
  const mobMoreDropdown = document.getElementById('mobile-more-dropdown');
  const btnDesktopNewMenu = document.getElementById('btn-desktop-new-menu');
  const desktopNewDropdown = document.getElementById('desktop-new-dropdown');
  const btnDesktopExportMenu = document.getElementById('btn-desktop-export-menu');
  const desktopExportDropdown = document.getElementById('desktop-export-dropdown');

  const closeDesktopHeaderDropdowns = () => {
    if (desktopNewDropdown) desktopNewDropdown.classList.add('hidden');
    if (btnDesktopNewMenu) btnDesktopNewMenu.setAttribute('aria-expanded', 'false');
    if (desktopExportDropdown) desktopExportDropdown.classList.add('hidden');
    if (btnDesktopExportMenu) btnDesktopExportMenu.setAttribute('aria-expanded', 'false');
  };

  const closeMobileMoreDropdown = () => {
    if (mobMoreDropdown) mobMoreDropdown.classList.add('hidden');
    if (btnMobMore) btnMobMore.setAttribute('aria-expanded', 'false');
    closeDesktopHeaderDropdowns();
  };

  if (btnDesktopNewMenu && desktopNewDropdown) {
    btnDesktopNewMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = desktopNewDropdown.classList.contains('hidden');
      closeMobileMoreDropdown();
      if (isHidden) {
        desktopNewDropdown.classList.remove('hidden');
        btnDesktopNewMenu.setAttribute('aria-expanded', 'true');
        refreshIcons();
      }
    });
    desktopNewDropdown.addEventListener('click', () => closeDesktopHeaderDropdowns());
  }

  if (btnDesktopExportMenu && desktopExportDropdown) {
    btnDesktopExportMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = desktopExportDropdown.classList.contains('hidden');
      closeMobileMoreDropdown();
      if (isHidden) {
        desktopExportDropdown.classList.remove('hidden');
        btnDesktopExportMenu.setAttribute('aria-expanded', 'true');
        refreshIcons();
      }
    });
    desktopExportDropdown.addEventListener('click', () => closeDesktopHeaderDropdowns());
  }

  document.getElementById('close-lightbox-btn').addEventListener('click', closeLightbox);
  document.getElementById('photo-lightbox-modal').addEventListener('click', (e) => {
    if (e.target.id === 'photo-lightbox-modal') closeLightbox();
  });

  document.getElementById('btn-save-report').addEventListener('click', saveCurrentReport);
  document.getElementById('btn-mobile-save').addEventListener('click', saveCurrentReport);
  document.getElementById('btn-new-report').addEventListener('click', startNewReport);
  document.getElementById('btn-next-day-report').addEventListener('click', startNextDayReport);

  document.getElementById('btn-export-word').addEventListener('click', openWordExportModal);
  document.getElementById('btn-desktop-open-output-hub')?.addEventListener('click', () => openOutputHubModal(false));
  document.getElementById('btn-mobile-output-hub')?.addEventListener('click', () => openOutputHubModal(false));
  document.getElementById('close-output-hub-btn').addEventListener('click', closeOutputHubModal);
  document.getElementById('cancel-output-hub-btn').addEventListener('click', closeOutputHubModal);
  document.getElementById('output-hub-modal').addEventListener('click', (e) => {
    if (e.target.id === 'output-hub-modal') closeOutputHubModal();
  });
  document.querySelectorAll('#hub-time-mode-group .hub-time-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiPrefs.wordTimeMode = btn.dataset.hubTimeMode || 'full';
      savePrefs();
      refreshOutputHubChecklist();
    });
  });
  document.getElementById('hub-toggle-prices')?.addEventListener('change', (e) => {
    uiPrefs.showPrices = Boolean(e.target.checked);
    savePrefs();
    renderBillingFields();
    renderPositions();
    refreshOutputHubChecklist();
  });
  document.getElementById('hub-toggle-preview-btn')?.addEventListener('click', () => {
    document.getElementById('hub-share-preview-box')?.classList.toggle('hidden');
  });
  document.getElementById('hub-btn-word')?.addEventListener('click', () => exportToWord(uiPrefs.wordTimeMode || 'full'));
  document.getElementById('hub-btn-excel')?.addEventListener('click', () => {
    closeOutputHubModal();
    exportToExcel();
  });
  document.getElementById('hub-btn-print')?.addEventListener('click', () => {
    closeOutputHubModal();
    syncHeaderPrintMirrors();
    window.print();
  });
  document.getElementById('hub-btn-csv')?.addEventListener('click', () => {
    closeOutputHubModal();
    exportToCsv();
  });
  document.getElementById('hub-btn-native-share')?.addEventListener('click', () => {
    shareCurrentReport();
  });

  document.getElementById('btn-export-excel').addEventListener('click', exportToExcel);

  // Mobile Top-Header & Overflow-Menü
  const btnMobTopNew = document.getElementById('btn-mobile-top-new');
  if (btnMobTopNew) btnMobTopNew.addEventListener('click', startNewReport);

  const btnMobTopHist = document.getElementById('btn-mobile-top-history');
  if (btnMobTopHist) btnMobTopHist.addEventListener('click', openHistoryDrawer);

  const btnMobTopSave = document.getElementById('btn-mobile-top-save');
  if (btnMobTopSave) btnMobTopSave.addEventListener('click', saveCurrentReport);

  if (btnMobMore && mobMoreDropdown) {
    btnMobMore.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = mobMoreDropdown.classList.contains('hidden');
      if (isHidden) {
        mobMoreDropdown.classList.remove('hidden');
        btnMobMore.setAttribute('aria-expanded', 'true');
        refreshIcons();
      } else {
        closeMobileMoreDropdown();
      }
    });

    mobMoreDropdown.querySelectorAll('button[data-mobile-menu-action]').forEach((item) => {
      item.addEventListener('click', () => {
        const act = item.dataset.mobileMenuAction;
        closeMobileMoreDropdown();
        if (act === 'next-day') startNextDayReport();
        else if (act === 'masterdata') openMasterDataDrawer('customers');
        else if (act === 'word') openWordExportModal();
        else if (act === 'excel') exportToExcel();
        else if (act === 'csv') exportToCsv();
        else if (act === 'share') shareCurrentReport();
        else if (act === 'print') {
          syncHeaderPrintMirrors();
          window.print();
        } else if (act === 'output-hub') {
          openOutputHubModal(false);
        }
      });
    });
  }

  // Zentraler Click-Handler zum Schließen offener Dropdowns & Popups
  document.addEventListener('click', (e) => {
    if (desktopNewDropdown && !desktopNewDropdown.classList.contains('hidden') && !desktopNewDropdown.contains(e.target) && !btnDesktopNewMenu?.contains(e.target)) {
      desktopNewDropdown.classList.add('hidden');
      btnDesktopNewMenu?.setAttribute('aria-expanded', 'false');
    }
    if (desktopExportDropdown && !desktopExportDropdown.classList.contains('hidden') && !desktopExportDropdown.contains(e.target) && !btnDesktopExportMenu?.contains(e.target)) {
      desktopExportDropdown.classList.add('hidden');
      btnDesktopExportMenu?.setAttribute('aria-expanded', 'false');
    }
    if (mobMoreDropdown && !mobMoreDropdown.classList.contains('hidden') && !mobMoreDropdown.contains(e.target) && !btnMobMore?.contains(e.target)) {
      closeMobileMoreDropdown();
    }
    const popup = document.getElementById('textarea-autocomplete-popup');
    if (popup && !popup.classList.contains('hidden') && !popup.contains(e.target) && e.target !== activeAutocompleteTextarea) {
      closeTextareaAutocomplete();
    }
  });

  document.getElementById('btn-export-csv').addEventListener('click', exportToCsv);
  document.getElementById('btn-share-report').addEventListener('click', () => openOutputHubModal(true));
  document.getElementById('btn-print').addEventListener('click', () => {
    syncHeaderPrintMirrors();
    window.print();
  });

  document.getElementById('btn-share-download-photos').addEventListener('click', downloadAllPhotos);

  document.getElementById('btn-share-copy').addEventListener('click', async () => {
    const ta = document.getElementById('share-preview-text');
    const txt = ta.value;
    try {
      await navigator.clipboard.writeText(txt);
      showToast('Zusammenfassung in die Zwischenablage kopiert.', 'success');
    } catch (e) {
      document.getElementById('hub-share-preview-box')?.classList.remove('hidden');
      ta.focus();
      ta.select();
      showToast('Automatisches Kopieren blockiert – Text wurde zum Kopieren markiert.', 'info');
    }
  });

  document.getElementById('btn-share-whatsapp').addEventListener('click', () => {
    const txt = document.getElementById('share-preview-text').value;
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
  });

  document.getElementById('btn-share-mail').addEventListener('click', () => {
    const txt = document.getElementById('share-preview-text').value;
    const subject = `Leistungsnachweis ${currentReport.id || ''} (${formatDateGerman(currentReport.datum)})`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(txt)}`;
  });

  // Archiv-Drawer
  document.getElementById('btn-open-history').addEventListener('click', openHistoryDrawer);
  document.getElementById('close-history-btn').addEventListener('click', closeHistoryDrawer);
  document.getElementById('close-history-footer-btn').addEventListener('click', closeHistoryDrawer);
  document.getElementById('history-backdrop').addEventListener('click', closeHistoryDrawer);
  document.getElementById('history-search').addEventListener('input', (e) => renderHistoryList(e.target.value));
  document.getElementById('history-filter-chips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-hist-filter]');
    if (!chip) return;
    activeHistoryFilter = chip.dataset.histFilter;
    renderHistoryList(document.getElementById('history-search').value);
  });

  document.getElementById('history-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-hist-action]');
    if (!btn) return;
    const action = btn.dataset.histAction;
    const id = btn.dataset.id;
    const found = savedReports.find((r) => r.id === id);
    if (!found) return;

    if (action === 'load' || action === 'export') {
      signatureEditMode.contractor = false;
      signatureEditMode.customer = false;
      currentReport = normalizeReport(JSON.parse(JSON.stringify(found)));
      activePositionIndex = 0;
      saveDraft();
      renderHeaderFields();
      renderBillingFields();
      renderPositions();
      renderPhotos();
      renderSignatures();
      updateArchiveBadge();
      closeHistoryDrawer();
      if ((!Array.isArray(currentReport.fotos) || currentReport.fotos.length === 0) && Number(currentReport.cloudPhotoCount || 0) > 0) {
        reloadCurrentReportPhotosFromCloud(true);
      }
      if (action === 'export') {
        openOutputHubModal(false);
      } else {
        showToast(`Nachweis (${found.id}) geladen.`, 'info');
      }
    } else if (action === 'duplicate') {
      const dup = JSON.parse(JSON.stringify(found));
      dup.id = generateNextDocumentId(true);
      dup.datum = getTodayISO();
      dup.updatedAt = new Date().toISOString();
      let sourceFotos = Array.isArray(dup.fotos) ? dup.fotos : [];
      if (sourceFotos.length === 0 && Number(found.cloudPhotoCount || 0) > 0 && window.StundenzettelCloud?.fetchReportPhotos) {
        try {
          sourceFotos = await window.StundenzettelCloud.fetchReportPhotos(found.id);
        } catch (err) {
          sourceFotos = [];
        }
      }
      dup.fotos = sourceFotos.map((f) => ({
        ...f,
        id: 'foto-' + Math.random().toString(36).substring(2, 9),
        cloudSynced: false
      }));
      dup.cloudPhotoCount = 0;
      dup.signatures = {
        contractor: '',
        customer: '',
        contractorPlaceDate: buildDefaultSignaturePlaceDate('contractor', dup),
        customerPlaceDate: buildDefaultSignaturePlaceDate('customer', dup)
      };
      signatureEditMode.contractor = false;
      signatureEditMode.customer = false;
      currentReport = dup;
      activePositionIndex = 0;
      saveDraft();
      renderHeaderFields();
      renderBillingFields();
      renderPositions();
      renderPhotos();
      renderSignatures();
      updateArchiveBadge();
      closeHistoryDrawer();
      showToast(`Kopie mit neuer Nummer (${dup.id}) erstellt.`, 'success');
    } else if (action === 'delete') {
      const ok = await showConfirmDialog({
        title: `Nachweis (${found.id}) löschen?`,
        message: `Soll der Nachweis für „${found.kunde || 'Unbekannt'}“ dauerhaft aus dem Archiv gelöscht werden?`,
        confirmText: 'Löschen'
      });
      if (!ok) return;
      savedReports = savedReports.filter((r) => r.id !== id);
      await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
      if (window.StundenzettelCloud?.deleteReport) {
        window.StundenzettelCloud.deleteReport(id);
      }
      updateArchiveBadge();
      updateStorageQuotaUI();
      renderHistoryList(document.getElementById('history-search').value);
      showToast('Nachweis gelöscht.', 'info');
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentReport();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      addNewPosition();
      showToast('Neue Position hinzugefügt.', 'info');
    } else if (e.key === 'Escape') {
      closeHistoryDrawer();
      closeMasterDataDrawer();
      closeOutputHubModal();
      closeLightbox();
      closeMobileMoreDropdown();
    }
  });

  const handleSigViewportChange = () => {
    autoResizeAllFields();
    if (signaturePads.contractor) signaturePads.contractor.handleViewportResize();
    if (signaturePads.customer) signaturePads.customer.handleViewportResize();
  };
  window.addEventListener('resize', handleSigViewportChange);
  window.addEventListener('orientationchange', () => {
    setTimeout(handleSigViewportChange, 120);
    setTimeout(handleSigViewportChange, 350);
  });
}

// =========================================================================
// AUTOCOMPLETE-POPOVER FÜR MEHRZEILIGE TEXTAREAS (TÄTIGKEIT & MATERIAL)
// =========================================================================
let activeAutocompleteTextarea = null;
let activeAutocompleteIndex = -1;
let activeAutocompleteMatches = [];

function getAutocompleteTokenInfo(textarea) {
  const val = textarea.value || '';
  const cursor = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : val.length;
  const before = val.slice(0, cursor);
  const after = val.slice(cursor);
  const sepMatch = before.match(/([,\n;])([^,\n;]*)$/);
  const tokenStart = sepMatch ? sepMatch.index + 1 : 0;
  const rawSegment = before.slice(tokenStart);
  const leadingSpaces = rawSegment.match(/^\s*/)[0];
  const query = rawSegment.trim();
  return {
    val,
    cursor,
    tokenStart,
    leadingSpaces,
    query,
    after
  };
}

function closeTextareaAutocomplete() {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (popup) {
    popup.classList.add('hidden');
    popup.innerHTML = '';
  }
  activeAutocompleteTextarea = null;
  activeAutocompleteIndex = -1;
  activeAutocompleteMatches = [];
}

function positionTextareaAutocomplete(textarea) {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (!popup || popup.classList.contains('hidden')) return;
  const rect = textarea.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  const popupHeight = Math.min(popup.offsetHeight || 200, 224);
  popup.style.width = Math.max(220, Math.min(rect.width, 380)) + 'px';
  popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px';

  if (spaceBelow < popupHeight + 12 && rect.top > popupHeight + 12) {
    popup.style.top = (rect.top - popupHeight - 4) + 'px';
  } else {
    popup.style.top = (rect.bottom + 4) + 'px';
  }
}

function applyTextareaAutocompleteSelection(selectedTerm) {
  const textarea = activeAutocompleteTextarea;
  if (!textarea || !selectedTerm) return;

  const { val, tokenStart, leadingSpaces, after } = getAutocompleteTokenInfo(textarea);
  const prefix = val.slice(0, tokenStart) + (tokenStart > 0 && !leadingSpaces ? ' ' : leadingSpaces);
  const newValue = prefix + selectedTerm + after;
  const newCursorPos = prefix.length + selectedTerm.length;

  textarea.value = newValue;
  textarea.focus();
  if (typeof textarea.setSelectionRange === 'function') {
    textarea.setSelectionRange(newCursorPos, newCursorPos);
  }

  const index = parseInt(textarea.dataset.index, 10);
  const field = textarea.dataset.field;
  if (!isNaN(index) && field && currentReport.positionen[index]) {
    currentReport.positionen[index][field] = newValue;
    autoResizeField(textarea);
    const mirrorEl = document.querySelector(`[data-print-mirror="${index}-${field}"]`);
    if (mirrorEl) mirrorEl.textContent = newValue.trim() || '-';
    document.querySelectorAll(`.pos-input[data-index="${index}"][data-field="${field}"]`).forEach((inp) => {
      if (inp !== textarea) {
        inp.value = newValue;
        autoResizeField(inp);
      }
    });
    saveDraft();
  }

  closeTextareaAutocomplete();
}

function updateTextareaAutocomplete(textarea, showAllOnEmpty = false) {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (!popup || !textarea || textarea.tagName !== 'TEXTAREA') return;

  const field = textarea.dataset.field;
  if (field !== 'taetigkeit' && field !== 'material') {
    closeTextareaAutocomplete();
    return;
  }

  const sourceList = field === 'taetigkeit'
    ? (savedTerms.taetigkeiten || [])
    : (savedTerms.materialien || []);

  const { query } = getAutocompleteTokenInfo(textarea);
  const qLower = query.toLowerCase();

  if (!qLower && !showAllOnEmpty) {
    closeTextareaAutocomplete();
    return;
  }

  const matches = sourceList.filter((item) => {
    if (!item) return false;
    if (!qLower) return true;
    const itemLower = item.toLowerCase();
    return itemLower.includes(qLower) && itemLower !== qLower;
  }).slice(0, 10);

  if (matches.length === 0) {
    closeTextareaAutocomplete();
    return;
  }

  activeAutocompleteTextarea = textarea;
  activeAutocompleteMatches = matches;
  activeAutocompleteIndex = -1;

  popup.innerHTML = `
    <div class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-100 flex items-center justify-between">
      <span>${field === 'taetigkeit' ? 'Vorschläge Tätigkeit' : 'Vorschläge Material'}</span>
      <span>↵ Übernehmen</span>
    </div>
    ${matches.map((term, idx) => `
      <button
        type="button"
        data-ac-idx="${idx}"
        class="ac-option-btn w-full text-left px-3 py-2 text-xs sm:text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-700 transition-soft flex items-center justify-between gap-2"
      >
        <span class="truncate">${escapeHtml(term)}</span>
      </button>
    `).join('')}
  `;

  popup.classList.remove('hidden');
  positionTextareaAutocomplete(textarea);
}

function highlightTextareaAutocompleteOption() {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (!popup) return;
  popup.querySelectorAll('.ac-option-btn').forEach((btn, idx) => {
    if (idx === activeAutocompleteIndex) {
      btn.classList.add('bg-brand-50', 'text-brand-700', 'font-semibold');
      btn.scrollIntoView({ block: 'nearest' });
    } else {
      btn.classList.remove('bg-brand-50', 'text-brand-700', 'font-semibold');
    }
  });
}

function bindTextareaAutocompleteEvents() {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (!popup) return;

  const handleFieldFocusOrInput = (e, isFocus = false) => {
    const ta = e.target;
    if (!ta || ta.tagName !== 'TEXTAREA' || !ta.classList.contains('pos-input')) return;
    if (ta.dataset.field === 'taetigkeit' || ta.dataset.field === 'material') {
      updateTextareaAutocomplete(ta, isFocus);
    } else {
      closeTextareaAutocomplete();
    }
  };

  elTableBody.addEventListener('focusin', (e) => handleFieldFocusOrInput(e, true));
  elViewCardsWrapper.addEventListener('focusin', (e) => handleFieldFocusOrInput(e, true));
  elTableBody.addEventListener('input', (e) => handleFieldFocusOrInput(e, false));
  elViewCardsWrapper.addEventListener('input', (e) => handleFieldFocusOrInput(e, false));

  const handleKeydown = (e) => {
    if (!activeAutocompleteTextarea || popup.classList.contains('hidden')) return;
    if (e.target !== activeAutocompleteTextarea) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeAutocompleteIndex = (activeAutocompleteIndex + 1) % activeAutocompleteMatches.length;
      highlightTextareaAutocompleteOption();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeAutocompleteIndex = (activeAutocompleteIndex - 1 + activeAutocompleteMatches.length) % activeAutocompleteMatches.length;
      highlightTextareaAutocompleteOption();
    } else if (e.key === 'Enter' && activeAutocompleteIndex >= 0) {
      e.preventDefault();
      e.stopPropagation();
      applyTextareaAutocompleteSelection(activeAutocompleteMatches[activeAutocompleteIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeTextareaAutocomplete();
    }
  };

  elTableBody.addEventListener('keydown', handleKeydown);
  elViewCardsWrapper.addEventListener('keydown', handleKeydown);

  popup.addEventListener('mousedown', (e) => {
    const btn = e.target.closest('.ac-option-btn');
    if (!btn) return;
    e.preventDefault();
    const idx = parseInt(btn.dataset.acIdx, 10);
    if (!isNaN(idx) && activeAutocompleteMatches[idx]) {
      applyTextareaAutocompleteSelection(activeAutocompleteMatches[idx]);
    }
  });

  window.addEventListener('scroll', () => {
    if (activeAutocompleteTextarea) positionTextareaAutocomplete(activeAutocompleteTextarea);
  }, true);
  window.addEventListener('resize', () => {
    if (activeAutocompleteTextarea) positionTextareaAutocomplete(activeAutocompleteTextarea);
  });
}

async function init() {
  await loadAllStorage();
  renderQuickTaskChips();
  renderQuickMaterialChips();
  renderDatalists();
  applyViewMode();
  renderHeaderFields();
  renderBillingFields();
  renderPositions();
  renderPhotos();
  initSignaturePad('contractor', 'sig-canvas-contractor', 'sig-placeholder-contractor');
  initSignaturePad('customer', 'sig-canvas-customer', 'sig-placeholder-customer');
  renderSignatures();
  updateArchiveBadge();
  await updateStorageQuotaUI();
  bindEvents();
  bindTextareaAutocompleteEvents();
  refreshIcons();
  if ((!Array.isArray(currentReport.fotos) || currentReport.fotos.length === 0) && Number(currentReport.cloudPhotoCount || 0) > 0) {
    setTimeout(() => reloadCurrentReportPhotosFromCloud(true), 800);
  }
}

window.StundenzettelApp = {
  getState: () => ({
    masterData: JSON.parse(JSON.stringify(masterData)),
    savedTerms: JSON.parse(JSON.stringify(savedTerms)),
    savedReports: JSON.parse(JSON.stringify(savedReports)),
    currentReport: JSON.parse(JSON.stringify(currentReport))
  }),
  applyCloudMasterData: (remoteMasterData, remoteSavedTerms) => {
    if (remoteMasterData && typeof remoteMasterData === 'object') {
      masterData = {
        company: { ...DEFAULT_COMPANY_DATA, ...(remoteMasterData.company || {}) },
        billing: {
          ...DEFAULT_BILLING_DATA,
          ...(remoteMasterData.billing || {}),
          rates: { ...DEFAULT_BILLING_DATA.rates, ...(remoteMasterData.billing?.rates || {}) }
        },
        customers: Array.isArray(remoteMasterData.customers) ? remoteMasterData.customers : [],
        projects: Array.isArray(remoteMasterData.projects) ? remoteMasterData.projects : [],
        numbering: {
          prefix: remoteMasterData.numbering?.prefix ?? `${new Date().getFullYear()}-`,
          nextNumber: Math.max(masterData.numbering?.nextNumber || 1, remoteMasterData.numbering?.nextNumber || 1),
          padLength: remoteMasterData.numbering?.padLength ?? 3
        },
        updatedAt: remoteMasterData.updatedAt || new Date().toISOString()
      };
      try { localStorage.setItem(STORAGE_KEY_MASTERDATA, JSON.stringify(masterData)); } catch (e) {}
    }
    if (remoteSavedTerms && typeof remoteSavedTerms === 'object') {
      ['kunden', 'projekte', 'taetigkeiten', 'materialien'].forEach((k) => {
        if (Array.isArray(remoteSavedTerms[k])) {
          savedTerms[k] = Array.from(new Set([...savedTerms[k], ...remoteSavedTerms[k]]));
        }
      });
      try { localStorage.setItem(STORAGE_KEY_HISTORY_TERMS, JSON.stringify(savedTerms)); } catch (e) {}
    }
    renderDatalists();
    renderCompanyBranding();
    renderMasterDataUI();
    renderPositions();
    updateTotals();
  },
  _mergeRemoteReportsList: (remoteReportsList) => {
    let changed = false;
    remoteReportsList.forEach((rem) => {
      if (!rem || !rem.id) return;
      const normalized = normalizeReport(rem);
      const idx = savedReports.findIndex((r) => r.id === normalized.id);
      if (idx === -1) {
        savedReports.push(normalized);
        changed = true;
      } else {
        const localRep = savedReports[idx];
        const localTs = new Date(localRep.updatedAt || 0).getTime();
        const remoteTs = new Date(normalized.updatedAt || 0).getTime();
        if (remoteTs > localTs + 3000) {
          if (normalized.fotos.length === 0 && Array.isArray(localRep.fotos) && localRep.fotos.length > 0) {
            normalized.fotos = localRep.fotos;
            normalized.cloudPhotoCount = localRep.fotos.length;
          }
          if (!normalized.signatures.contractor && localRep.signatures?.contractor) {
            normalized.signatures.contractor = localRep.signatures.contractor;
          }
          if (!normalized.signatures.customer && localRep.signatures?.customer) {
            normalized.signatures.customer = localRep.signatures.customer;
          }
          savedReports[idx] = normalized;
          changed = true;
        } else {
          if (!localRep.signatures) localRep.signatures = { contractor: '', customer: '' };
          if (!localRep.signatures.contractor && normalized.signatures?.contractor) {
            localRep.signatures.contractor = normalized.signatures.contractor;
            changed = true;
          }
          if (!localRep.signatures.customer && normalized.signatures?.customer) {
            localRep.signatures.customer = normalized.signatures.customer;
            changed = true;
          }
          if (normalized.fotos.length === 0 && Array.isArray(localRep.fotos) && localRep.fotos.length > 0) {
            if (Number(localRep.cloudPhotoCount || 0) !== localRep.fotos.length) {
              localRep.cloudPhotoCount = localRep.fotos.length;
              changed = true;
            }
          }
        }
      }
    });
    if (changed) {
      savedReports.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      idbStore.set(STORAGE_KEY_REPORTS, savedReports).catch((e) => console.warn('IndexedDB Sync-Fehler:', e));
      updateArchiveBadge();
      updateStorageQuotaUI();
      const histDrawer = document.getElementById('history-drawer');
      if (histDrawer && !histDrawer.classList.contains('hidden')) {
        renderHistoryList(document.getElementById('history-search').value);
      }
    }
  },
  applyCloudReports: (remoteReportsList) => {
    if (!Array.isArray(remoteReportsList)) return;
    window.StundenzettelApp._mergeRemoteReportsList(remoteReportsList);
  },
  syncCloudReportsSnapshot: (remoteReportsList) => {
    if (!Array.isArray(remoteReportsList)) return;
    const remoteIds = new Set(remoteReportsList.map((r) => r?.id).filter(Boolean));
    window.StundenzettelApp._mergeRemoteReportsList(remoteReportsList);
    return remoteIds;
  },
  updateLocalPhotoSyncState: (reportId, syncedPhotos) => {
    if (currentReport && currentReport.id === reportId) {
      currentReport.fotos = syncedPhotos;
      currentReport.cloudPhotoCount = syncedPhotos.filter((p) => p.cloudSynced).length;
      idbStore.set(STORAGE_KEY_DRAFT, JSON.parse(JSON.stringify(currentReport))).catch(() => {});
      renderPhotos();
    }
    const idx = savedReports.findIndex((r) => r.id === reportId);
    if (idx >= 0) {
      savedReports[idx].fotos = syncedPhotos;
      savedReports[idx].cloudPhotoCount = syncedPhotos.filter((p) => p.cloudSynced).length;
      idbStore.set(STORAGE_KEY_REPORTS, savedReports).catch(() => {});
    }
    updateStorageQuotaUI();
  },
  removeCloudReportLocally: (reportId) => {
    const before = savedReports.length;
    savedReports = savedReports.filter((r) => r.id !== reportId);
    if (savedReports.length !== before) {
      idbStore.set(STORAGE_KEY_REPORTS, savedReports).catch((e) => console.warn('IndexedDB Sync-Fehler:', e));
      updateArchiveBadge();
      updateStorageQuotaUI();
      const histDrawer = document.getElementById('history-drawer');
      if (histDrawer && !histDrawer.classList.contains('hidden')) {
        renderHistoryList(document.getElementById('history-search').value);
      }
    }
  },
  notify: (msg, type = 'info') => showToast(msg, type)
};

init();

// 1. Offline-Cache Service Worker (ausgelagert in ./sw.js, da Browser keine Blob-URLs zulassen)
(function registerOfflineServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker Registrierung fehlgeschlagen:', err);
    });
  });
})();

// 2. Mobile Tastatur: fokussiertes Eingabefeld in Modals/Drawers automatisch sichtbar halten
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el || !['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
  if (window.innerWidth > 768) return;
  const inDrawerOrModal = el.closest('#masterdata-drawer, #history-drawer, #output-hub-modal');
  if (inDrawerOrModal) {
    setTimeout(() => {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) {}
    }, 320);
  }
});
