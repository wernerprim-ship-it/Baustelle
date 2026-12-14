/* ==========================================================================
   DATEI: js/app.js
   Anwendungslogik, Event-Handling, Tastaturkürzel & Initialisierung
   ========================================================================== */

let confirmCallback = null;
let currentHistoryFilter = 'all';
let currentMasterDataTab = 'customers';
let currentActiveTextField = null;
let draftSaveTimeout = null;

function scheduleDraftSave() {
  clearTimeout(draftSaveTimeout);
  draftSaveTimeout = setTimeout(() => {
    try {
      const report = getCurrentReportData();
      saveCurrentDraftToStorage(report);
    } catch (e) {
      console.warn('Entwurf konnte nicht automatisch gespeichert werden:', e);
    }
  }, 400);
}

/* ==========================================================================
   BESTÄTIGUNGS-DIALOG (MODAL)
   ========================================================================== */
function openConfirmModal(title, message, onConfirm, okLabel = 'Bestätigen', okClass = 'bg-rose-600 hover:bg-rose-700') {
  const modal = document.getElementById('confirm-modal');
  const titleEl = document.getElementById('confirm-title');
  const msgEl = document.getElementById('confirm-message');
  const okBtn = document.getElementById('confirm-ok-btn');

  if (!modal || !okBtn) {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;
  okBtn.textContent = okLabel;
  okBtn.className = `px-4 py-2 rounded-xl text-sm font-semibold text-white transition-soft ${okClass}`;

  confirmCallback = onConfirm;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeConfirmModal() {
  const modal = document.getElementById('confirm-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  confirmCallback = null;
}

/* ==========================================================================
   BERICHT LADEN, SPEICHERN, NEU & FOLGETAG
   ========================================================================== */
function loadReportIntoForm(reportInput) {
  const report = normalizeReport(reportInput);
  currentReportId = report.id || generateNextDocumentId();

  const kundeEl = document.getElementById('input-kunde');
  const projektEl = document.getElementById('input-projekt');
  const datumEl = document.getElementById('input-datum');
  const adresseEl = document.getElementById('input-adresse');
  const travelEl = document.getElementById('input-bill-travel');
  const kmEl = document.getElementById('input-bill-km');
  const matCostEl = document.getElementById('input-bill-material-cost');
  const placeContractorEl = document.getElementById('input-sig-place-contractor');
  const placeCustomerEl = document.getElementById('input-sig-place-customer');

  if (kundeEl) kundeEl.value = report.kunde || '';
  if (projektEl) projektEl.value = report.projekt || '';
  if (datumEl) datumEl.value = report.datum || getTodayISO();
  if (adresseEl) {
    adresseEl.value = report.adresse || '';
    autoResizeTextarea(adresseEl);
  }

  if (travelEl) travelEl.value = report.travelCost ? String(report.travelCost) : '';
  if (kmEl) kmEl.value = report.travelKm ? String(report.travelKm) : '';
  if (matCostEl) matCostEl.value = report.materialCost ? String(report.materialCost) : '';

  const defaultPlace = buildDefaultSignaturePlace(report.datum);
  if (placeContractorEl) placeContractorEl.value = report.signaturePlaceContractor || defaultPlace;
  if (placeCustomerEl) placeCustomerEl.value = report.signaturePlaceCustomer || defaultPlace;

  // Positionen rendern
  renderAllPositions(report.positions);

  // Unterschriften laden & sperren
  setSignatureEditMode('contractor', false);
  setSignatureEditMode('customer', false);
  loadSignatureFromDataUrl('contractor', report.signatureContractor || '');
  loadSignatureFromDataUrl('customer', report.signatureCustomer || '');

  // Fotos laden
  currentPhotos = Array.isArray(report.photos) ? report.photos.map((p) => ({ ...p })) : [];
  renderPhotosGrid();

  // Badges & Summen aktualisieren
  const idBadge = document.getElementById('header-doc-id-badge');
  const printId = document.getElementById('print-id-display');
  const printPhotoId = document.getElementById('print-photo-doc-id');
  if (idBadge) idBadge.textContent = currentReportId;
  if (printId) printId.textContent = currentReportId;
  if (printPhotoId) printPhotoId.textContent = currentReportId;

  syncHeaderMirrors();
  updateTotals();
  updateSaveStatusBadge(report.updatedAt ? 'Gespeichert' : 'Entwurf', Boolean(report.updatedAt));
}

function updateSaveStatusBadge(label, isSaved = false) {
  const badge = document.getElementById('save-status-badge');
  if (!badge) return;
  badge.innerHTML = isSaved
    ? `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> ${escapeHtml(label)}`
    : `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> ${escapeHtml(label)}`;
  badge.className = isSaved
    ? 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0'
    : 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 shrink-0';
}

async function saveCurrentReport() {
  const report = getCurrentReportData();
  if (!report.kunde && !report.projekt && report.positions.every((p) => !p.taetigkeit && !p.material)) {
    showToast('Bitte mindestens einen Kunden oder eine Tätigkeit eingeben.', 'warning');
    return;
  }

  report.updatedAt = new Date().toISOString();
  const reports = loadSavedReports();
  const existingIndex = reports.findIndex((r) => r.id === report.id);

  if (existingIndex >= 0) {
    reports[existingIndex] = report;
  } else {
    reports.unshift(report);
    advanceDocumentNumberIfMatching(report.id);
  }

  // Stammdaten & Autocomplete-Begriffe automatisch lernen
  learnFromReport(report);
  refreshAutocompleteDatalists();
  renderQuickChips();
  renderMasterDataLists();

  await saveReportsToStorage(reports);
  saveCurrentDraftToStorage(report);

  if (window.CloudSync && typeof window.CloudSync.pushReport === 'function') {
    window.CloudSync.pushReport(report);
  }

  updateHistoryBadge();
  renderHistoryList();
  updateStorageQuotaDisplay();
  updateSaveStatusBadge('Gespeichert', true);
  showToast(`Leistungsnachweis ${report.id} gespeichert.`, 'success');
}

function createNewBlankReport() {
  const nextId = generateNextDocumentId();
  const today = getTodayISO();
  const defaultPlace = buildDefaultSignaturePlace(today);

  const blank = normalizeReport({
    id: nextId,
    kunde: '',
    projekt: '',
    datum: today,
    adresse: '',
    positions: [createDefaultPosition('08:00', '16:30', 30)],
    signatureContractor: '',
    signatureCustomer: '',
    signaturePlaceContractor: defaultPlace,
    signaturePlaceCustomer: defaultPlace,
    photos: []
  });

  loadReportIntoForm(blank);
  saveCurrentDraftToStorage(blank);
  showToast(`Neuer Leistungsnachweis (${nextId}) angelegt.`, 'info');
}

function createNextDayReport() {
  const current = getCurrentReportData();
  const nextId = generateNextDocumentId();

  let nextDateStr = getTodayISO();
  if (current.datum) {
    const parts = current.datum.split('-').map(Number);
    if (parts.length === 3) {
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      d.setDate(d.getDate() + 1);
      nextDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }

  const defaultPlace = buildDefaultSignaturePlace(nextDateStr);
  const nextReport = normalizeReport({
    id: nextId,
    kunde: current.kunde || '',
    projekt: current.projekt || '',
    datum: nextDateStr,
    adresse: current.adresse || '',
    positions: [createDefaultPosition('08:00', '16:30', 30)],
    signatureContractor: '',
    signatureCustomer: '',
    signaturePlaceContractor: defaultPlace,
    signaturePlaceCustomer: defaultPlace,
    photos: []
  });

  loadReportIntoForm(nextReport);
  saveCurrentDraftToStorage(nextReport);
  showToast(`Folgetag (${formatGermanDate(nextDateStr)}) mit Kundendaten angelegt.`, 'success');
}

/* ==========================================================================
   POSITIONEN HINZUFÜGEN, DUPLIZIEREN, LÖSCHEN & AKTUALISIEREN
   ========================================================================== */
function getNextSeamlessStartTime() {
  const positions = collectPositionsFromDOM();
  if (positions.length === 0) return '08:00';
  const last = positions[positions.length - 1];
  return last && last.ende ? last.ende : '08:00';
}

function addNewPositionRow(prefill = null) {
  const start = prefill?.start || getNextSeamlessStartTime();
  const ende = prefill?.ende || addMinutesToTimeStr(start, 60);
  const pos = createDefaultPosition(start, ende, prefill?.pause ?? 0);
  if (prefill) {
    if (prefill.qualifikation) pos.qualifikation = prefill.qualifikation;
    if (prefill.taetigkeit) pos.taetigkeit = prefill.taetigkeit;
    if (prefill.material) pos.material = prefill.material;
    if (prefill.sonstiges) pos.sonstiges = prefill.sonstiges;
  }

  const tbody = document.getElementById('positions-table-body');
  const cardsWrap = document.getElementById('view-cards-wrapper');
  const nextIdx = collectPositionsFromDOM().length;

  if (tbody) tbody.appendChild(createTableRowElement(pos, nextIdx));
  if (cardsWrap) cardsWrap.appendChild(createCardElement(pos, nextIdx));

  renumberAllPositions();
  updateTotals();
  scheduleDraftSave();

  // Fokus auf Tätigkeitsfeld der neuen Position setzen
  const targetSelector = getViewMode() === 'cards'
    ? `#view-cards-wrapper .position-item[data-pos-id="${pos.id}"] textarea[data-field="taetigkeit"]`
    : `#positions-table-body .position-item[data-pos-id="${pos.id}"] textarea[data-field="taetigkeit"]`;
  const ta = document.querySelector(targetSelector);
  if (ta) {
    ta.focus();
    currentActiveTextField = ta;
  }
}

function duplicatePositionById(posId) {
  const positions = collectPositionsFromDOM();
  const source = positions.find((p) => p.id === posId);
  if (!source) return;
  addNewPositionRow({
    start: source.ende || source.start,
    ende: addMinutesToTimeStr(source.ende || source.start, 60),
    pause: 0,
    qualifikation: source.qualifikation,
    taetigkeit: source.taetigkeit,
    material: source.material,
    sonstiges: source.sonstiges
  });
  showToast('Position dupliziert.', 'info');
}

function deletePositionById(posId) {
  const items = document.querySelectorAll(`.position-item[data-pos-id="${posId}"]`);
  items.forEach((el) => el.remove());

  if (collectPositionsFromDOM().length === 0) {
    renderAllPositions([createDefaultPosition('08:00', '16:30', 30)]);
  } else {
    renumberAllPositions();
    updateTotals();
  }
  scheduleDraftSave();
}

function syncPositionPairFields(posId, field, value, sourceEl) {
  document.querySelectorAll(`.position-item[data-pos-id="${posId}"]`).forEach((container) => {
    const mirror = container.querySelector(`[data-field="${field}"]`);
    if (mirror && mirror !== sourceEl) {
      mirror.value = value;
      if (mirror.tagName === 'TEXTAREA') autoResizeTextarea(mirror);
    }
    if (container.classList.contains('position-card-item')) {
      updateSingleCardPreview(container);
    }
  });
}

/* ==========================================================================
   SCHNELL-CHIPS & MEHRZEILIGES AUTOCOMPLETE
   ========================================================================== */
function insertQuickChipText(targetField, textToInsert) {
  if (!textToInsert) return;
  let target = currentActiveTextField && document.body.contains(currentActiveTextField) && currentActiveTextField.dataset.field === targetField
    ? currentActiveTextField
    : null;

  if (!target) {
    const viewSel = getViewMode() === 'cards' ? '#view-cards-wrapper' : '#positions-table-body';
    const allFields = document.querySelectorAll(`${viewSel} textarea[data-field="${targetField}"]`);
    if (allFields.length > 0) target = allFields[allFields.length - 1];
  }

  if (!target) return;

  const currentVal = target.value.trim();
  target.value = currentVal ? `${currentVal}, ${textToInsert}` : textToInsert;
  autoResizeTextarea(target);

  const posItem = target.closest('.position-item');
  if (posItem) {
    syncPositionPairFields(posItem.dataset.posId, targetField, target.value, target);
  }
  updateTotals();
  scheduleDraftSave();
  target.focus();
}

function showTextareaAutocomplete(textarea) {
  const popup = document.getElementById('textarea-autocomplete-popup');
  if (!popup) return;

  const field = textarea.dataset.field;
  if (field !== 'taetigkeit' && field !== 'material') {
    popup.classList.add('hidden');
    return;
  }

  const lines = textarea.value.split('\n');
  const currentLine = (lines[lines.length - 1] || '').trim().toLowerCase();
  if (currentLine.length < 2) {
    popup.classList.add('hidden');
    return;
  }

  const md = loadMasterData();
  const pool = field === 'taetigkeit'
    ? [...DEFAULT_QUICK_TASKS, ...(md.tasks || [])]
    : [...DEFAULT_QUICK_MATERIALS, ...(md.materials || [])];
  const uniquePool = Array.from(new Set(pool));

  const matches = uniquePool
    .filter((item) => item.toLowerCase().includes(currentLine) && item.toLowerCase() !== currentLine)
    .slice(0, 8);

  if (matches.length === 0) {
    popup.classList.add('hidden');
    return;
  }

  const rect = textarea.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 280))}px`;
  popup.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - 230)}px`;
  popup.style.width = `${Math.max(220, Math.min(rect.width, 360))}px`;

  popup.innerHTML = matches.map((m) => `
    <button type="button" class="ac-suggestion-btn w-full text-left px-3 py-1.5 text-xs text-slate-800 hover:bg-brand-50 hover:text-brand-800 transition-soft block truncate">
      ${escapeHtml(m)}
    </button>
  `).join('');

  popup.querySelectorAll('.ac-suggestion-btn').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      lines[lines.length - 1] = btn.textContent.trim();
      textarea.value = lines.join('\n');
      autoResizeTextarea(textarea);
      const posItem = textarea.closest('.position-item');
      if (posItem) {
        syncPositionPairFields(posItem.dataset.posId, field, textarea.value, textarea);
      }
      popup.classList.add('hidden');
      scheduleDraftSave();
    });
  });

  popup.classList.remove('hidden');
}

/* ==========================================================================
   ARCHIV-DRAWER (GESPEICHERTE NACHWEISE)
   ========================================================================== */
function openHistoryDrawer() {
  const drawer = document.getElementById('history-drawer');
  if (!drawer) return;
  renderHistoryList();
  drawer.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeHistoryDrawer() {
  document.getElementById('history-drawer')?.classList.add('hidden');
}

function renderHistoryList() {
  const listEl = document.getElementById('history-list');
  const countEl = document.getElementById('history-count');
  const filteredCountEl = document.getElementById('history-filtered-count');
  const filteredHoursEl = document.getElementById('history-filtered-hours');
  const searchEl = document.getElementById('history-search');
  if (!listEl) return;

  const allReports = loadSavedReports();
  if (countEl) countEl.textContent = `${allReports.length} Nachweis(e) gespeichert`;
  updateHistoryBadge();

  const q = (searchEl?.value || '').trim().toLowerCase();
  const currentMonthPrefix = getTodayISO().slice(0, 7);

  const filtered = allReports.filter((rep) => {
    if (currentHistoryFilter === 'unsigned' && rep.signatureCustomer) return false;
    if (currentHistoryFilter === 'signed' && !rep.signatureCustomer) return false;
    if (currentHistoryFilter === 'photos' && (!rep.photos || rep.photos.length === 0)) return false;
    if (currentHistoryFilter === 'month' && !(rep.datum || '').startsWith(currentMonthPrefix)) return false;

    if (!q) return true;
    const hay = [rep.id, rep.kunde, rep.projekt, rep.adresse, formatGermanDate(rep.datum)].join(' ').toLowerCase();
    return hay.includes(q);
  });

  let sumMinutes = 0;
  filtered.forEach((rep) => {
    sumMinutes += calculateReportFinancials(rep).totalMinutes;
  });

  if (filteredCountEl) filteredCountEl.textContent = `${filtered.length} Nachweis(e)`;
  if (filteredHoursEl) {
    filteredHoursEl.textContent = `Gesamt: ${formatMinutesToHHMM(sumMinutes)} Std. (${formatMinutesToDecimal(sumMinutes)} h)`;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="bg-white border border-dashed border-slate-200 rounded-2xl p-8 text-center text-slate-500">
        <p class="text-sm font-semibold text-slate-700">Keine passenden Nachweise gefunden</p>
        <p class="text-xs text-slate-400 mt-1">Passe den Suchbegriff oder den Filter oben an.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered.map((rep) => {
    const calc = calculateReportFinancials(rep);
    const isCurrent = rep.id === currentReportId;
    const isSigned = Boolean(rep.signatureCustomer);
    const photoCount = (rep.photos || []).length;

    return `
      <div class="bg-white rounded-xl border ${isCurrent ? 'border-brand-400 ring-2 ring-brand-500/15' : 'border-slate-200'} p-3.5 shadow-2xs space-y-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-slate-100 text-slate-800">${escapeHtml(rep.id)}</span>
              <span class="text-xs font-semibold text-slate-600">${formatGermanDate(rep.datum)}</span>
              ${isSigned
                ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Unterschrieben</span>'
                : '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">Offen</span>'}
              ${photoCount > 0 ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">${photoCount} Foto(s)</span>` : ''}
            </div>
            <div class="text-sm font-bold text-slate-900 truncate mt-1">${escapeHtml(rep.kunde || 'Ohne Kunde')}</div>
            ${rep.projekt ? `<div class="text-xs text-slate-500 truncate">${escapeHtml(rep.projekt)}</div>` : ''}
          </div>
          <div class="text-right shrink-0">
            <div class="text-sm font-bold text-brand-700 tabular-nums">${formatMinutesToHHMM(calc.totalMinutes)} Std.</div>
            <div class="text-[11px] text-slate-500 tabular-nums">(${formatMinutesToDecimal(calc.totalMinutes)} h)</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-100">
          <button type="button" data-hist-action="load" data-rep-id="${escapeHtml(rep.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 transition-soft">
            Öffnen
          </button>
          <button type="button" data-hist-action="word" data-rep-id="${escapeHtml(rep.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-soft">
            Word
          </button>
          <button type="button" data-hist-action="excel" data-rep-id="${escapeHtml(rep.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-soft">
            Excel
          </button>
          <button type="button" data-hist-action="hub" data-rep-id="${escapeHtml(rep.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-soft">
            Teilen
          </button>
          <button type="button" data-hist-action="delete" data-rep-id="${escapeHtml(rep.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-soft" title="Nachweis löschen">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) lucide.createIcons();

  listEl.querySelectorAll('[data-hist-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.histAction;
      const repId = btn.dataset.repId;
      const target = loadSavedReports().find((r) => r.id === repId);
      if (!target) return;

      if (action === 'load') {
        loadReportIntoForm(target);
        saveCurrentDraftToStorage(target);
        closeHistoryDrawer();
        showToast(`Nachweis ${target.id} geladen.`, 'success');
      } else if (action === 'word') {
        exportToWord(target);
      } else if (action === 'excel') {
        exportToExcel(target);
      } else if (action === 'hub') {
        openOutputHubModal(target);
      } else if (action === 'delete') {
        openConfirmModal(
          'Nachweis löschen',
          `Möchten Sie den Leistungsnachweis ${target.id} (${target.kunde || 'Ohne Kunde'}) wirklich dauerhaft löschen?`,
          async () => {
            const remaining = loadSavedReports().filter((r) => r.id !== target.id);
            await saveReportsToStorage(remaining);
            if (window.CloudSync && typeof window.CloudSync.deleteReport === 'function') {
              window.CloudSync.deleteReport(target.id);
            }
            renderHistoryList();
            updateStorageQuotaDisplay();
            showToast(`Nachweis ${target.id} gelöscht.`, 'info');
          },
          'Löschen'
        );
      }
    });
  });
}

/* ==========================================================================
   STAMMDATEN-DRAWER (KUNDEN, PROJEKTE, FIRMA, SÄTZE, NUMMERN, BACKUP)
   ========================================================================== */
function openMasterDataDrawer(initialTab = 'customers') {
  const drawer = document.getElementById('masterdata-drawer');
  if (!drawer) return;
  switchMasterDataTab(initialTab);
  renderMasterDataLists();
  populateCompanyForm();
  populateBillingForm();
  populateNumberingForm();
  updateStorageQuotaDisplay();
  drawer.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function closeMasterDataDrawer() {
  document.getElementById('masterdata-drawer')?.classList.add('hidden');
}

function switchMasterDataTab(tabKey) {
  currentMasterDataTab = tabKey;
  document.querySelectorAll('.md-tab-btn').forEach((btn) => {
    const isActive = btn.dataset.mdTab === tabKey;
    btn.className = isActive
      ? 'md-tab-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 border-brand-600 text-brand-700 transition-soft'
      : 'md-tab-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border-b-2 border-transparent text-slate-500 hover:text-slate-800 transition-soft';
  });

  ['customers', 'projects', 'company', 'billing', 'numbering', 'backup'].forEach((key) => {
    const panel = document.getElementById(`md-panel-${key}`);
    if (panel) panel.classList.toggle('hidden', key !== tabKey);
  });
}

function renderMasterDataLists() {
  const md = loadMasterData();
  const custCountEl = document.getElementById('md-count-customers');
  const projCountEl = document.getElementById('md-count-projects');
  if (custCountEl) custCountEl.textContent = String((md.customers || []).length);
  if (projCountEl) projCountEl.textContent = String((md.projects || []).length);

  // Kundenliste
  const custListEl = document.getElementById('md-customer-list');
  const custSearch = (document.getElementById('md-cust-search')?.value || '').trim().toLowerCase();
  if (custListEl) {
    const customers = (md.customers || []).filter((c) =>
      !custSearch || [c.name, c.address, c.defaultProject, c.note].join(' ').toLowerCase().includes(custSearch)
    );

    if (customers.length === 0) {
      custListEl.innerHTML = '<div class="text-xs text-slate-400 text-center py-4 bg-white rounded-xl border border-dashed border-slate-200">Keine Kunden gespeichert.</div>';
    } else {
      custListEl.innerHTML = customers.map((c) => `
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm font-bold text-slate-900 truncate">${escapeHtml(c.name)}</div>
            ${c.address ? `<div class="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">${escapeHtml(c.address)}</div>` : ''}
            <div class="flex flex-wrap gap-2 mt-1 text-[11px] text-slate-500">
              ${c.defaultProject ? `<span class="px-2 py-0.5 rounded bg-slate-100">Projekt: ${escapeHtml(c.defaultProject)}</span>` : ''}
              ${c.hourlyRate ? `<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">${formatCurrency(c.hourlyRate)} €/h</span>` : ''}
              ${c.note ? `<span>${escapeHtml(c.note)}</span>` : ''}
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-use-cust="${escapeHtml(c.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 transition-soft">Übernehmen</button>
            <button type="button" data-edit-cust="${escapeHtml(c.id)}" class="p-1.5 rounded-lg text-slate-500 hover:text-brand-700 hover:bg-slate-100" title="Bearbeiten"><i data-lucide="pencil" class="w-4 h-4"></i></button>
            <button type="button" data-del-cust="${escapeHtml(c.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Löschen"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>
      `).join('');
    }
  }

  // Projektliste
  const projListEl = document.getElementById('md-project-list');
  const projSearch = (document.getElementById('md-proj-search')?.value || '').trim().toLowerCase();
  if (projListEl) {
    const projects = (md.projects || []).filter((p) =>
      !projSearch || [p.name, p.customerName, p.address].join(' ').toLowerCase().includes(projSearch)
    );

    if (projects.length === 0) {
      projListEl.innerHTML = '<div class="text-xs text-slate-400 text-center py-4 bg-white rounded-xl border border-dashed border-slate-200">Keine Projekte gespeichert.</div>';
    } else {
      projListEl.innerHTML = projects.map((p) => `
        <div class="bg-white p-3.5 rounded-xl border border-slate-200 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm font-bold text-slate-900 truncate">${escapeHtml(p.name)}</div>
            ${p.customerName ? `<div class="text-xs font-medium text-brand-700 mt-0.5">Kunde: ${escapeHtml(p.customerName)}</div>` : ''}
            ${p.address ? `<div class="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap">${escapeHtml(p.address)}</div>` : ''}
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-use-proj="${escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 transition-soft">Übernehmen</button>
            <button type="button" data-edit-proj="${escapeHtml(p.id)}" class="p-1.5 rounded-lg text-slate-500 hover:text-brand-700 hover:bg-slate-100" title="Bearbeiten"><i data-lucide="pencil" class="w-4 h-4"></i></button>
            <button type="button" data-del-proj="${escapeHtml(p.id)}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Löschen"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>
      `).join('');
    }
  }

  if (window.lucide) lucide.createIcons();
  bindMasterDataItemEvents();
}

function bindMasterDataItemEvents() {
  document.querySelectorAll('[data-use-cust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cust = (loadMasterData().customers || []).find((c) => c.id === btn.dataset.useCust);
      if (!cust) return;
      document.getElementById('input-kunde').value = cust.name || '';
      if (cust.address) {
        const addrEl = document.getElementById('input-adresse');
        addrEl.value = cust.address;
        autoResizeTextarea(addrEl);
      }
      if (cust.defaultProject && !document.getElementById('input-projekt').value) {
        document.getElementById('input-projekt').value = cust.defaultProject;
      }
      syncHeaderMirrors();
      updateTotals();
      scheduleDraftSave();
      closeMasterDataDrawer();
      showToast(`Kunde „${cust.name}“ übernommen.`, 'success');
    });
  });

  document.querySelectorAll('[data-edit-cust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cust = (loadMasterData().customers || []).find((c) => c.id === btn.dataset.editCust);
      if (!cust) return;
      document.getElementById('md-cust-id').value = cust.id;
      document.getElementById('md-cust-name').value = cust.name || '';
      document.getElementById('md-cust-default-proj').value = cust.defaultProject || '';
      const addr = document.getElementById('md-cust-address');
      addr.value = cust.address || '';
      autoResizeTextarea(addr);
      document.getElementById('md-cust-rate').value = cust.hourlyRate || '';
      document.getElementById('md-cust-note').value = cust.note || '';
      document.getElementById('md-cust-form-title').textContent = 'Kunde bearbeiten';
      document.getElementById('md-cust-submit-label').textContent = 'Änderungen speichern';
      document.getElementById('btn-md-cust-cancel-edit').classList.remove('hidden');
    });
  });

  document.querySelectorAll('[data-del-cust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const md = loadMasterData();
      md.customers = (md.customers || []).filter((c) => c.id !== btn.dataset.delCust);
      saveMasterDataToStorage(md);
      refreshAutocompleteDatalists();
      renderMasterDataLists();
      window.CloudSync?.pushMasterData();
      showToast('Kunde entfernt.', 'info');
    });
  });

  document.querySelectorAll('[data-use-proj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const proj = (loadMasterData().projects || []).find((p) => p.id === btn.dataset.useProj);
      if (!proj) return;
      document.getElementById('input-projekt').value = proj.name || '';
      if (proj.customerName) document.getElementById('input-kunde').value = proj.customerName;
      if (proj.address) {
        const addrEl = document.getElementById('input-adresse');
        addrEl.value = proj.address;
        autoResizeTextarea(addrEl);
      }
      syncHeaderMirrors();
      updateTotals();
      scheduleDraftSave();
      closeMasterDataDrawer();
      showToast(`Projekt „${proj.name}“ übernommen.`, 'success');
    });
  });

  document.querySelectorAll('[data-edit-proj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const proj = (loadMasterData().projects || []).find((p) => p.id === btn.dataset.editProj);
      if (!proj) return;
      document.getElementById('md-proj-id').value = proj.id;
      document.getElementById('md-proj-name').value = proj.name || '';
      document.getElementById('md-proj-customer').value = proj.customerName || '';
      const addr = document.getElementById('md-proj-address');
      addr.value = proj.address || '';
      autoResizeTextarea(addr);
      document.getElementById('md-proj-form-title').textContent = 'Projekt bearbeiten';
      document.getElementById('md-proj-submit-label').textContent = 'Änderungen speichern';
      document.getElementById('btn-md-proj-cancel-edit').classList.remove('hidden');
    });
  });

  document.querySelectorAll('[data-del-proj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const md = loadMasterData();
      md.projects = (md.projects || []).filter((p) => p.id !== btn.dataset.delProj);
      saveMasterDataToStorage(md);
      refreshAutocompleteDatalists();
      renderMasterDataLists();
      window.CloudSync?.pushMasterData();
      showToast('Projekt entfernt.', 'info');
    });
  });
}

function populateCompanyForm() {
  const comp = loadCompanyProfile();
  document.getElementById('comp-name').value = comp.name || '';
  document.getElementById('comp-street').value = comp.street || '';
  document.getElementById('comp-city').value = comp.city || '';
  document.getElementById('comp-email').value = comp.email || '';
  document.getElementById('comp-phone').value = comp.phone || '';
  document.getElementById('comp-mobile').value = comp.mobile || '';
  document.getElementById('comp-extra').value = comp.extra || '';
  applyCompanyBrandingToDOM();
}

function populateBillingForm() {
  const b = loadBillingSettings();
  document.getElementById('bill-rate-meister').value = b.rateMeister ?? 65;
  document.getElementById('bill-rate-geselle').value = b.rateGeselle ?? 50;
  document.getElementById('bill-rate-azubi').value = b.rateAzubi ?? 40;
  document.getElementById('bill-rate-pauschale').value = b.ratePauschale ?? 25;
  document.getElementById('bill-vat-rate').value = String(b.vatRate ?? 19);
  document.getElementById('bill-travel-flat').value = b.travelFlat ?? 25;
  document.getElementById('bill-km-rate').value = b.kmRate ?? 0.5;
}

function populateNumberingForm() {
  const num = loadNumberingSettings();
  const prefixEl = document.getElementById('num-prefix');
  const nextEl = document.getElementById('num-next');
  const padEl = document.getElementById('num-pad');
  const previewEl = document.getElementById('num-preview');
  if (prefixEl) prefixEl.value = num.prefix ?? '2026-';
  if (nextEl) nextEl.value = num.nextNumber ?? 1;
  if (padEl) padEl.value = String(num.padLength ?? 3);
  if (previewEl) previewEl.textContent = formatDocumentNumber(num.prefix, num.nextNumber, num.padLength);
}

/* ==========================================================================
   SEKTIONEN EIN-/AUSKLAPPEN & SCHNELLNAVIGATION
   ========================================================================== */
function setupSectionToggles() {
  const states = getSectionStates();
  const configs = [
    { key: 'header', barId: 'header-toggle-bar', bodyId: 'header-collapsible-body', iconId: 'header-chevron-icon', ignoreSelector: '#btn-quick-open-customers' },
    { key: 'signatures', barId: 'signatures-toggle-bar', bodyId: 'signatures-collapsible-body', iconId: 'signatures-chevron-icon' },
    { key: 'photos', barId: 'photos-toggle-bar', bodyId: 'photos-collapsible-body', iconId: 'photos-chevron-icon', ignoreSelector: '#btn-take-photo-quick' }
  ];

  configs.forEach((cfg) => {
    const bar = document.getElementById(cfg.barId);
    const body = document.getElementById(cfg.bodyId);
    const icon = document.getElementById(cfg.iconId);
    if (!bar || !body) return;

    const applyState = (collapsed) => {
      body.classList.toggle('hidden', collapsed);
      if (icon) icon.setAttribute('data-lucide', collapsed ? 'chevron-down' : 'chevron-up');
      if (cfg.key === 'header') {
        const summary = document.getElementById('header-collapsed-summary');
        if (summary) summary.classList.toggle('hidden', !collapsed);
      }
      if (cfg.key === 'signatures' && !collapsed) {
        setTimeout(() => {
          resizeSignatureCanvas('contractor');
          resizeSignatureCanvas('customer');
        }, 30);
      }
      if (window.lucide) lucide.createIcons();
    };

    applyState(Boolean(states[cfg.key]));

    bar.addEventListener('click', (e) => {
      if (cfg.ignoreSelector && e.target.closest(cfg.ignoreSelector)) return;
      const current = getSectionStates();
      const nextCollapsed = !current[cfg.key];
      current[cfg.key] = nextCollapsed;
      setSectionStates(current);
      applyState(nextCollapsed);
    });
  });

  document.querySelectorAll('[data-jump-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.jumpSection);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

/* ==========================================================================
   HAUPT-INITIALISIERUNG (DOMContentLoaded)
   ========================================================================== */
document.addEventListener('DOMContentLoaded', async () => {
  // 1. Asynchrone IndexedDB-Daten vorab in den Cache laden
  await initIndexedDBStore();

  // 2. Branding, Stammdaten, Autocomplete & Schnell-Chips aufbauen
  applyCompanyBrandingToDOM();
  refreshAutocompleteDatalists();
  renderQuickChips();
  updateHistoryBadge();
  updateStorageQuotaDisplay();

  // 3. UI-Einstellungen anwenden
  const round15El = document.getElementById('toggle-round-15');
  const showPricesEl = document.getElementById('toggle-show-prices');
  if (round15El) round15El.checked = getRound15Enabled();
  if (showPricesEl) showPricesEl.checked = getShowPrices();
  applyViewModeUI(getViewMode());
  applyQuickChipsVisibilityUI(getQuickChipsVisible());
  setupSectionToggles();

  // 4. Touch-Unterschriften & Foto-Upload initialisieren
  initSignaturePads();
  initPhotoHandlers();
  initOutputHubListeners();

  // 5. Gespeicherten Entwurf laden oder neuen Beleg anlegen
  const draft = loadCurrentDraft();
  if (draft) {
    loadReportIntoForm(draft);
  } else {
    createNewBlankReport();
  }

  // 6. Kopffeld-Events (Kunde, Projekt, Datum, Adresse)
  const kundeEl = document.getElementById('input-kunde');
  const projektEl = document.getElementById('input-projekt');
  const datumEl = document.getElementById('input-datum');
  const adresseEl = document.getElementById('input-adresse');

  kundeEl?.addEventListener('input', () => {
    const md = loadMasterData();
    const match = (md.customers || []).find((c) => c.name.toLowerCase() === kundeEl.value.trim().toLowerCase());
    if (match) {
      if (match.address && adresseEl && !adresseEl.value.trim()) {
        adresseEl.value = match.address;
        autoResizeTextarea(adresseEl);
      }
      if (match.defaultProject && projektEl && !projektEl.value.trim()) {
        projektEl.value = match.defaultProject;
      }
    }
    syncHeaderMirrors();
    updateTotals();
    updateSaveStatusBadge('Ungespeichert', false);
    scheduleDraftSave();
  });

  projektEl?.addEventListener('input', () => {
    const md = loadMasterData();
    const match = (md.projects || []).find((p) => p.name.toLowerCase() === projektEl.value.trim().toLowerCase());
    if (match && match.address && adresseEl && !adresseEl.value.trim()) {
      adresseEl.value = match.address;
      autoResizeTextarea(adresseEl);
    }
    syncHeaderMirrors();
    updateSaveStatusBadge('Ungespeichert', false);
    scheduleDraftSave();
  });

  datumEl?.addEventListener('change', () => {
    const newPlace = buildDefaultSignaturePlace(datumEl.value);
    const p1 = document.getElementById('input-sig-place-contractor');
    const p2 = document.getElementById('input-sig-place-customer');
    if (p1) p1.value = newPlace;
    if (p2) p2.value = newPlace;
    syncHeaderMirrors();
    updateSaveStatusBadge('Ungespeichert', false);
    scheduleDraftSave();
  });

  adresseEl?.addEventListener('input', () => {
    autoResizeTextarea(adresseEl);
    syncHeaderMirrors();
    updateSaveStatusBadge('Ungespeichert', false);
    scheduleDraftSave();
  });

  // 7. Delegation für alle Positions-Eingaben (Tabelle & Karten)
  const handlePositionInput = (e) => {
    const target = e.target;
    const posItem = target.closest('.position-item');
    if (!posItem) return;

    const posId = posItem.dataset.posId;
    const field = target.dataset.field;
    if (!field) return;

    if (target.tagName === 'TEXTAREA') {
      autoResizeTextarea(target);
      currentActiveTextField = target;
      showTextareaAutocomplete(target);
    }

    syncPositionPairFields(posId, field, target.value, target);
    updateTotals();
    updateSaveStatusBadge('Ungespeichert', false);
    scheduleDraftSave();
  };

  document.getElementById('positions-table-body')?.addEventListener('input', handlePositionInput);
  document.getElementById('positions-table-body')?.addEventListener('change', handlePositionInput);
  document.getElementById('view-cards-wrapper')?.addEventListener('input', handlePositionInput);
  document.getElementById('view-cards-wrapper')?.addEventListener('change', handlePositionInput);

  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.matches('textarea[data-field="taetigkeit"], textarea[data-field="material"]')) {
      currentActiveTextField = e.target;
    }
  });

  document.addEventListener('click', (e) => {
    const popup = document.getElementById('textarea-autocomplete-popup');
    if (popup && !popup.contains(e.target) && !e.target.matches('textarea[data-field]')) {
      popup.classList.add('hidden');
    }

    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const posItem = actionBtn.closest('.position-item');
      const posId = posItem?.dataset.posId;
      const action = actionBtn.dataset.action;

      if (action === 'duplicate' && posId) duplicatePositionById(posId);
      if (action === 'delete' && posId) deletePositionById(posId);
      if (action === 'toggle-card' && posItem) {
        const isCollapsed = posItem.classList.toggle('is-card-collapsed');
        const body = posItem.querySelector('.card-collapsible-body');
        const chev = posItem.querySelector('.card-chevron');
        if (body) body.classList.toggle('hidden', isCollapsed);
        if (chev) chev.setAttribute('data-lucide', isCollapsed ? 'chevron-down' : 'chevron-up');
        updateSingleCardPreview(posItem);
        if (window.lucide) lucide.createIcons();
      }
      if (action === 'voice') {
        startVoiceRecognitionForField(actionBtn.dataset.voiceTarget, posItem, actionBtn);
      }
    }
  });

  // 8. Ansichts- & Einstellungs-Buttons
  document.getElementById('btn-view-cards')?.addEventListener('click', () => {
    setViewMode('cards');
    applyViewModeUI('cards');
    renderAllPositions(collectPositionsFromDOM());
  });

  document.getElementById('btn-view-table')?.addEventListener('click', () => {
    setViewMode('table');
    applyViewModeUI('table');
    renderAllPositions(collectPositionsFromDOM());
  });

  document.getElementById('btn-toggle-all-cards')?.addEventListener('click', () => {
    const cards = Array.from(document.querySelectorAll('#view-cards-wrapper .position-card-item'));
    const shouldCollapse = cards.some((c) => !c.classList.contains('is-card-collapsed'));
    cards.forEach((card) => {
      card.classList.toggle('is-card-collapsed', shouldCollapse);
      card.querySelector('.card-collapsible-body')?.classList.toggle('hidden', shouldCollapse);
      card.querySelector('.card-chevron')?.setAttribute('data-lucide', shouldCollapse ? 'chevron-down' : 'chevron-up');
      updateSingleCardPreview(card);
    });
    const label = document.getElementById('label-toggle-all-cards');
    if (label) label.textContent = shouldCollapse ? 'Alle auf' : 'Alle zu';
    if (window.lucide) lucide.createIcons();
  });

  document.getElementById('btn-toggle-quick-chips')?.addEventListener('click', () => {
    const next = !getQuickChipsVisible();
    setQuickChipsVisible(next);
    applyQuickChipsVisibilityUI(next);
  });

  round15El?.addEventListener('change', () => {
    setRound15Enabled(round15El.checked);
    updateTotals();
    scheduleDraftSave();
  });

  showPricesEl?.addEventListener('change', () => {
    setShowPrices(showPricesEl.checked);
    updateTotals();
    scheduleDraftSave();
  });

  // Kalkulationsfelder (Anfahrt, km, Materialpauschale)
  document.getElementById('input-bill-travel')?.addEventListener('input', () => {
    updateTotals();
    scheduleDraftSave();
  });

  document.getElementById('input-bill-km')?.addEventListener('input', () => {
    const km = parseFloat(document.getElementById('input-bill-km').value) || 0;
    const rate = loadBillingSettings().kmRate ?? 0.5;
    document.getElementById('input-bill-travel').value = km > 0 ? (km * rate).toFixed(2) : '';
    updateTotals();
    scheduleDraftSave();
  });

  document.getElementById('btn-apply-travel-flat')?.addEventListener('click', () => {
    const flat = loadBillingSettings().travelFlat ?? 25;
    document.getElementById('input-bill-km').value = '';
    document.getElementById('input-bill-travel').value = Number(flat).toFixed(2);
    updateTotals();
    scheduleDraftSave();
  });

  document.getElementById('input-bill-material-cost')?.addEventListener('input', () => {
    updateTotals();
    scheduleDraftSave();
  });

  // 9. Aktions-Buttons (Position, Neu, Folgetag, Speichern, Export, Drucken, Archiv, Stammdaten)
  document.getElementById('btn-add-position')?.addEventListener('click', () => addNewPositionRow());
  document.getElementById('btn-add-position-bottom')?.addEventListener('click', () => addNewPositionRow());
  document.getElementById('btn-mobile-add-pos')?.addEventListener('click', () => addNewPositionRow());

  document.getElementById('btn-new-report')?.addEventListener('click', createNewBlankReport);
  document.getElementById('btn-mobile-top-new')?.addEventListener('click', createNewBlankReport);
  document.getElementById('btn-next-day-report')?.addEventListener('click', createNextDayReport);

  document.getElementById('btn-save-report')?.addEventListener('click', saveCurrentReport);
  document.getElementById('btn-mobile-top-save')?.addEventListener('click', saveCurrentReport);
  document.getElementById('btn-mobile-save')?.addEventListener('click', saveCurrentReport);

  document.getElementById('btn-export-word')?.addEventListener('click', () => exportToWord());
  document.getElementById('btn-export-excel')?.addEventListener('click', () => exportToExcel());
  document.getElementById('btn-export-csv')?.addEventListener('click', () => exportToCsv());
  document.getElementById('btn-print')?.addEventListener('click', () => window.print());
  document.getElementById('btn-share-report')?.addEventListener('click', () => shareReport());
  document.getElementById('btn-desktop-open-output-hub')?.addEventListener('click', () => openOutputHubModal());
  document.getElementById('btn-mobile-output-hub')?.addEventListener('click', () => openOutputHubModal());

  // Archiv-Drawer
  document.getElementById('btn-open-history')?.addEventListener('click', openHistoryDrawer);
  document.getElementById('btn-mobile-top-history')?.addEventListener('click', openHistoryDrawer);
  document.getElementById('close-history-btn')?.addEventListener('click', closeHistoryDrawer);
  document.getElementById('close-history-footer-btn')?.addEventListener('click', closeHistoryDrawer);
  document.getElementById('history-backdrop')?.addEventListener('click', closeHistoryDrawer);
  document.getElementById('history-search')?.addEventListener('input', renderHistoryList);

  document.querySelectorAll('.hist-filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      currentHistoryFilter = chip.dataset.histFilter || 'all';
      document.querySelectorAll('.hist-filter-chip').forEach((c) => {
        const active = c === chip;
        c.className = active
          ? 'hist-filter-chip px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand-600 text-white border border-brand-600 shrink-0 transition-soft'
          : 'hist-filter-chip px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/70 shrink-0 transition-soft';
      });
      renderHistoryList();
    });
  });

  // Stammdaten-Drawer
  document.getElementById('btn-open-masterdata')?.addEventListener('click', () => openMasterDataDrawer('customers'));
  document.getElementById('btn-quick-open-customers')?.addEventListener('click', () => openMasterDataDrawer('customers'));
  document.getElementById('btn-mobile-pick-customer')?.addEventListener('click', () => openMasterDataDrawer('customers'));
  document.getElementById('btn-header-logo-click')?.addEventListener('click', () => openMasterDataDrawer('company'));
  document.getElementById('close-masterdata-btn')?.addEventListener('click', closeMasterDataDrawer);
  document.getElementById('close-masterdata-footer-btn')?.addEventListener('click', closeMasterDataDrawer);
  document.getElementById('masterdata-backdrop')?.addEventListener('click', closeMasterDataDrawer);

  document.querySelectorAll('.md-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchMasterDataTab(btn.dataset.mdTab));
  });

  document.getElementById('md-cust-search')?.addEventListener('input', renderMasterDataLists);
  document.getElementById('md-proj-search')?.addEventListener('input', renderMasterDataLists);

  // Kundenformular speichern
  document.getElementById('form-md-customer')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('md-cust-id').value || `cust_${Date.now()}`;
    const name = document.getElementById('md-cust-name').value.trim();
    if (!name) return;

    const md = loadMasterData();
    const entry = {
      id,
      name,
      defaultProject: document.getElementById('md-cust-default-proj').value.trim(),
      address: document.getElementById('md-cust-address').value.trim(),
      hourlyRate: parseFloat(document.getElementById('md-cust-rate').value) || null,
      note: document.getElementById('md-cust-note').value.trim()
    };

    const idx = (md.customers || []).findIndex((c) => c.id === id);
    if (idx >= 0) md.customers[idx] = entry;
    else md.customers.unshift(entry);

    saveMasterDataToStorage(md);
    e.target.reset();
    document.getElementById('md-cust-id').value = '';
    document.getElementById('md-cust-form-title').textContent = 'Neuen Kunden anlegen';
    document.getElementById('md-cust-submit-label').textContent = 'Kunde speichern';
    document.getElementById('btn-md-cust-cancel-edit').classList.add('hidden');

    refreshAutocompleteDatalists();
    renderMasterDataLists();
    window.CloudSync?.pushMasterData();
    showToast(`Kunde „${name}“ gespeichert.`, 'success');
  });

  document.getElementById('btn-md-cust-cancel-edit')?.addEventListener('click', () => {
    document.getElementById('form-md-customer')?.reset();
    document.getElementById('md-cust-id').value = '';
    document.getElementById('md-cust-form-title').textContent = 'Neuen Kunden anlegen';
    document.getElementById('md-cust-submit-label').textContent = 'Kunde speichern';
    document.getElementById('btn-md-cust-cancel-edit').classList.add('hidden');
  });

  // Projektformular speichern
  document.getElementById('form-md-project')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('md-proj-id').value || `proj_${Date.now()}`;
    const name = document.getElementById('md-proj-name').value.trim();
    if (!name) return;

    const md = loadMasterData();
    const entry = {
      id,
      name,
      customerName: document.getElementById('md-proj-customer').value.trim(),
      address: document.getElementById('md-proj-address').value.trim()
    };

    const idx = (md.projects || []).findIndex((p) => p.id === id);
    if (idx >= 0) md.projects[idx] = entry;
    else md.projects.unshift(entry);

    saveMasterDataToStorage(md);
    e.target.reset();
    document.getElementById('md-proj-id').value = '';
    document.getElementById('md-proj-form-title').textContent = 'Neues Projekt anlegen';
    document.getElementById('md-proj-submit-label').textContent = 'Projekt speichern';
    document.getElementById('btn-md-proj-cancel-edit').classList.add('hidden');

    refreshAutocompleteDatalists();
    renderMasterDataLists();
    window.CloudSync?.pushMasterData();
    showToast(`Projekt „${name}“ gespeichert.`, 'success');
  });

  document.getElementById('btn-md-proj-cancel-edit')?.addEventListener('click', () => {
    document.getElementById('form-md-project')?.reset();
    document.getElementById('md-proj-id').value = '';
    document.getElementById('md-proj-form-title').textContent = 'Neues Projekt anlegen';
    document.getElementById('md-proj-submit-label').textContent = 'Projekt speichern';
    document.getElementById('btn-md-proj-cancel-edit').classList.add('hidden');
  });

  // Firmendaten & Logo
  document.getElementById('form-md-company')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const current = loadCompanyProfile();
    const updated = {
      ...current,
      name: document.getElementById('comp-name').value.trim() || DEFAULT_COMPANY_PROFILE.name,
      street: document.getElementById('comp-street').value.trim(),
      city: document.getElementById('comp-city').value.trim(),
      email: document.getElementById('comp-email').value.trim(),
      phone: document.getElementById('comp-phone').value.trim(),
      mobile: document.getElementById('comp-mobile').value.trim(),
      extra: document.getElementById('comp-extra').value.trim()
    };
    saveCompanyProfileToStorage(updated);
    applyCompanyBrandingToDOM();
    window.CloudSync?.pushMasterData();
    showToast('Firmendaten gespeichert.', 'success');
  });

  document.getElementById('btn-upload-comp-logo')?.addEventListener('click', () => {
    document.getElementById('input-comp-logo')?.click();
  });

  document.getElementById('input-comp-logo')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const comp = loadCompanyProfile();
      comp.customLogoDataUrl = String(reader.result || '');
      saveCompanyProfileToStorage(comp);
      applyCompanyBrandingToDOM();
      window.CloudSync?.pushMasterData();
      showToast('Firmenlogo aktualisiert.', 'success');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btn-reset-comp-logo')?.addEventListener('click', () => {
    const comp = loadCompanyProfile();
    comp.customLogoDataUrl = '';
    saveCompanyProfileToStorage(comp);
    applyCompanyBrandingToDOM();
    window.CloudSync?.pushMasterData();
    showToast('Standard-Signet wiederhergestellt.', 'info');
  });

  document.getElementById('btn-restore-felten-defaults')?.addEventListener('click', () => {
    saveCompanyProfileToStorage({ ...DEFAULT_COMPANY_PROFILE });
    populateCompanyForm();
    window.CloudSync?.pushMasterData();
    showToast('Standardwerte (Schreinerei Edwin Felten) wiederhergestellt.', 'success');
  });

  // Stundensätze & Abrechnung
  document.getElementById('form-md-billing')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const updated = {
      rateMeister: parseFloat(document.getElementById('bill-rate-meister').value) || 0,
      rateGeselle: parseFloat(document.getElementById('bill-rate-geselle').value) || 0,
      rateAzubi: parseFloat(document.getElementById('bill-rate-azubi').value) || 0,
      ratePauschale: parseFloat(document.getElementById('bill-rate-pauschale').value) || 0,
      vatRate: parseFloat(document.getElementById('bill-vat-rate').value) || 0,
      travelFlat: parseFloat(document.getElementById('bill-travel-flat').value) || 0,
      kmRate: parseFloat(document.getElementById('bill-km-rate').value) || 0
    };
    saveBillingSettingsToStorage(updated);
    updateTotals();
    window.CloudSync?.pushMasterData();
    showToast('Verrechnungssätze gespeichert.', 'success');
  });

  // Belegnummern
  ['num-prefix', 'num-next', 'num-pad'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => {
      const prefix = document.getElementById('num-prefix').value;
      const next = parseInt(document.getElementById('num-next').value, 10) || 1;
      const pad = parseInt(document.getElementById('num-pad').value, 10) || 3;
      const preview = document.getElementById('num-preview');
      if (preview) preview.textContent = formatDocumentNumber(prefix, next, pad);
    });
  });

  document.getElementById('btn-save-numbering')?.addEventListener('click', () => {
    const settings = {
      prefix: document.getElementById('num-prefix').value,
      nextNumber: Math.max(1, parseInt(document.getElementById('num-next').value, 10) || 1),
      padLength: parseInt(document.getElementById('num-pad').value, 10) || 3
    };
    saveNumberingSettingsToStorage(settings);
    populateNumberingForm();
    window.CloudSync?.pushMasterData();
    showToast('Belegnummern-Einstellungen gespeichert.', 'success');
  });

  document.getElementById('btn-apply-num-to-current')?.addEventListener('click', () => {
    const num = loadNumberingSettings();
    currentReportId = formatDocumentNumber(num.prefix, num.nextNumber, num.padLength);
    document.getElementById('header-doc-id-badge').textContent = currentReportId;
    document.getElementById('print-id-display').textContent = currentReportId;
    document.getElementById('print-photo-doc-id').textContent = currentReportId;
    scheduleDraftSave();
    showToast(`Belegnummer ${currentReportId} auf aktuellen Nachweis angewendet.`, 'success');
  });

  // Backup Export & Import
  document.getElementById('btn-export-masterdata-only')?.addEventListener('click', () => {
    exportBackupJson(false);
    updateStorageQuotaDisplay();
  });

  document.getElementById('btn-export-full-backup')?.addEventListener('click', () => {
    exportBackupJson(true);
    updateStorageQuotaDisplay();
  });

  document.getElementById('btn-trigger-import-backup')?.addEventListener('click', () => {
    document.getElementById('input-backup-file')?.click();
  });

  document.getElementById('input-backup-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mode = document.querySelector('input[name="backup-import-mode"]:checked')?.value || 'merge';
    try {
      const text = await file.text();
      await importBackupJsonString(text, mode);
      refreshAutocompleteDatalists();
      renderQuickChips();
      renderMasterDataLists();
      renderHistoryList();
      updateStorageQuotaDisplay();
      window.CloudSync?.syncNow();
      showToast('Datensicherung erfolgreich eingespielt.', 'success');
    } catch (err) {
      showToast(`Fehler beim Import: ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  });

  // 10. Desktop- & Mobil-Dropdowns inkl. automatischem Schließen bei Auswahl
  const toggleDropdown = (btnId, menuId, otherMenuIds = []) => {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    if (!btn || !menu) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      otherMenuIds.forEach((id) => document.getElementById(id)?.classList.add('hidden'));
      const willShow = menu.classList.contains('hidden');
      menu.classList.toggle('hidden', !willShow);
      btn.setAttribute('aria-expanded', String(willShow));
    });
  };

  toggleDropdown('btn-desktop-new-menu', 'desktop-new-dropdown', ['desktop-export-dropdown', 'mobile-more-dropdown']);
  toggleDropdown('btn-desktop-export-menu', 'desktop-export-dropdown', ['desktop-new-dropdown', 'mobile-more-dropdown']);
  toggleDropdown('btn-mobile-more-menu', 'mobile-more-dropdown', ['desktop-new-dropdown', 'desktop-export-dropdown']);

  document.querySelectorAll('#desktop-new-dropdown button, #desktop-export-dropdown button, #mobile-more-dropdown button, #mobile-more-dropdown a').forEach((item) => {
    item.addEventListener('click', () => {
      document.getElementById('desktop-new-dropdown')?.classList.add('hidden');
      document.getElementById('desktop-export-dropdown')?.classList.add('hidden');
      document.getElementById('mobile-more-dropdown')?.classList.add('hidden');
    });
  });

  document.querySelectorAll('[data-mobile-menu-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.mobileMenuAction;
      if (act === 'next-day') createNextDayReport();
      else if (act === 'masterdata') openMasterDataDrawer('customers');
      else if (act === 'word') exportToWord();
      else if (act === 'excel') exportToExcel();
      else if (act === 'csv') exportToCsv();
      else if (act === 'share') shareReport();
      else if (act === 'print') window.print();
      else if (act === 'output-hub') openOutputHubModal();
    });
  });

  document.addEventListener('click', () => {
    document.getElementById('desktop-new-dropdown')?.classList.add('hidden');
    document.getElementById('desktop-export-dropdown')?.classList.add('hidden');
    document.getElementById('mobile-more-dropdown')?.classList.add('hidden');
  });

  // 11. Bestätigungs-Modal & Globale Tastaturkürzel
  document.getElementById('confirm-cancel-btn')?.addEventListener('click', closeConfirmModal);
  document.getElementById('confirm-ok-btn')?.addEventListener('click', () => {
    const cb = confirmCallback;
    closeConfirmModal();
    if (typeof cb === 'function') cb();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentReport();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      addNewPositionRow();
    } else if (e.key === 'Escape') {
      closeConfirmModal();
      closeOutputHubModal();
      closeHistoryDrawer();
      closeMasterDataDrawer();
      document.getElementById('photo-lightbox-modal')?.classList.add('hidden');
      document.getElementById('photo-lightbox-modal')?.classList.remove('flex');
    }
  });

  // 12. Service Worker registrieren (nur über http/https)
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker Registrierung übersprungen:', err);
    });
  }

  if (window.lucide) lucide.createIcons();
});

/* ==========================================================================
   SPRACHEINGABE (WEB SPEECH API)
   ========================================================================== */
function startVoiceRecognitionForField(fieldName, posItem, buttonEl) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('Spracheingabe wird von diesem Browser leider nicht unterstützt.', 'warning');
    return;
  }

  const target = posItem?.querySelector(`textarea[data-field="${fieldName}"]`);
  if (!target) return;

  const recognition = new SpeechRecognition();
  recognition.lang = 'de-DE';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  const originalHtml = buttonEl.innerHTML;
  buttonEl.classList.add('text-rose-600', 'bg-rose-50', 'border-rose-300');
  buttonEl.innerHTML = '<span class="w-2 h-2 rounded-full bg-rose-600 animate-ping"></span>';

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) {
      const existing = target.value.trim();
      target.value = existing ? `${existing} ${transcript}` : transcript;
      autoResizeTextarea(target);
      syncPositionPairFields(posItem.dataset.posId, fieldName, target.value, target);
      updateTotals();
      scheduleDraftSave();
      showToast('Spracheingabe übernommen.', 'success');
    }
  };

  recognition.onerror = () => {
    showToast('Spracheingabe abgebrochen oder kein Mikrofon verfügbar.', 'warning');
  };

  recognition.onend = () => {
    buttonEl.classList.remove('text-rose-600', 'bg-rose-50', 'border-rose-300');
    buttonEl.innerHTML = originalHtml;
    if (window.lucide) lucide.createIcons();
  };

  recognition.start();
}