'use strict';

// =========================================================================
// BENUTZEROBERFLÄCHE, FORMATIERUNG, POSITIONEN, SPRACHEINGABE & AUTOCOMPLETE
// Aktueller Stand: window.Cloud, Azubi 1L–3L, inkl. Archiv-Klick-Handler
// =========================================================================

const DEFAULT_CARPENTRY_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="64" height="64">
  <rect width="100" height="100" rx="12" fill="#2d3748"/>
  <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" fill="#f97316" font-family="sans-serif" font-size="36" font-weight="bold">EF</text>
</svg>`.trim();



function autoResizeField(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
        el.style.height = (el.scrollHeight + 2) + 'px';
    }
}

function autoResizeAllFields(root = document) {
    root.querySelectorAll('textarea.auto-grow').forEach((el) => autoResizeField(el));
}

function syncHeaderPrintMirrors() {
    const mKunde = document.getElementById('print-kunde-mirror');
    const mProjekt = document.getElementById('print-projekt-mirror');
    const mDatum = document.getElementById('print-datum-mirror');
    const mAdresse = document.getElementById('print-adresse-mirror');

    if (mKunde) mKunde.textContent = (currentReport.kunde || '').trim() || '-';
    if (mProjekt) mProjekt.textContent = (currentReport.projekt || '').trim() || '-';
    if (mDatum) mDatum.textContent = formatDateGerman(currentReport.datum);
    if (mAdresse) mAdresse.textContent = (currentReport.adresse || '').trim() || '-';
}

function getTodayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getCurrentHHMM() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatDateGerman(isoDate) {
    if (!isoDate || typeof isoDate !== 'string') return '--.--.----';
    const parts = isoDate.split('-');
    return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : isoDate;
}

function formatDateTimeGerman(isoString) {
    if (!isoString) return 'Noch keine Sicherung erstellt';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Noch keine Sicherung erstellt';
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const yr = d.getFullYear();
    const hr = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${day}.${mon}.${yr} um ${hr}:${min} Uhr`;
}

function formatDocNumber(prefix, num, pad) {
    const cleanPrefix = prefix ?? '';
    const n = Math.max(1, parseInt(num, 10) || 1);
    const p = Math.max(1, parseInt(pad, 10) || 1);
    return `${cleanPrefix}${String(n).padStart(p, '0')}`;
}

function generateNextDocumentId(consume = true) {
    const id = formatDocNumber(
        masterData.numbering.prefix,
        masterData.numbering.nextNumber,
        masterData.numbering.padLength
    );
    if (consume) {
        masterData.numbering.nextNumber = (parseInt(masterData.numbering.nextNumber, 10) || 1) + 1;
        saveMasterData();
    }
    return id;
}

function calculateRawMinutes(startTime, endTime) {
    if (!startTime || !endTime) return null;
    const sMatch = /^(\d{1,2}):(\d{2})$/.exec(startTime.trim());
    const eMatch = /^(\d{1,2}):(\d{2})$/.exec(endTime.trim());
    if (!sMatch || !eMatch) return null;

    const sH = parseInt(sMatch[1], 10);
    const sM = parseInt(sMatch[2], 10);
    const eH = parseInt(eMatch[1], 10);
    const eM = parseInt(eMatch[2], 10);
    if (sH > 23 || sM > 59 || eH > 23 || eM > 59) return null;

    const startTotal = sH * 60 + sM;
    let endTotal = eH * 60 + eM;
    if (endTotal < startTotal) {
        endTotal += 24 * 60;
    }
    return endTotal - startTotal;
}

function calculateNetMinutes(pos) {
    const raw = calculateRawMinutes(pos.startzeit, pos.endezeit);
    if (raw === null) return null;
    const pauseMins = Math.max(0, parseInt(pos.pause, 10) || 0);
    let net = Math.max(0, raw - pauseMins);

    if (uiPrefs.roundTo15 && net > 0) {
        net = Math.round(net / 15) * 15;
    }
    return net;
}

function isOvernightShift(startTime, endTime) {
    if (!startTime || !endTime) return false;
    const [sH, sM] = startTime.split(':').map(Number);
    const [eH, eM] = endTime.split(':').map(Number);
    if (isNaN(sH) || isNaN(eH)) return false;
    return (eH * 60 + eM) < (sH * 60 + sM);
}

function formatDuration(minutes) {
    if (minutes === null || isNaN(minutes) || minutes < 0) {
        return { hhmm: '--:--', decimal: '--,-- h' };
    }
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    const hhmm = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')} Std.`;
    const dec = `${(minutes / 60).toFixed(2).replace('.', ',')} h`;
    return { hhmm, decimal: dec };
}

function formatEuro(amount) {
    const num = Number(amount) || 0;
    return num.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

function roundCurrency(val) {
    const num = Number(val) || 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
}

function normalizeReport(rawReport) {
    const r = (rawReport && typeof rawReport === 'object') ? rawReport : {};
    const defBill = masterData.billing || DEFAULT_BILLING_DATA;
    const normalizedPositions = Array.isArray(r.positionen) && r.positionen.length > 0
        ? r.positionen.map((p) => ({
            id: (typeof p?.id === 'string' && p.id) ? p.id : ('pos-' + Math.random().toString(36).substring(2, 9)),
            startzeit: typeof p?.startzeit === 'string' ? p.startzeit : '',
            endezeit: typeof p?.endezeit === 'string' ? p.endezeit : '',
            pause: Math.max(0, parseInt(p?.pause, 10) || 0),
            qualifikation: ['meister', 'geselle', 'azubi1', 'azubi2', 'azubi3', 'azubi', 'pauschale'].includes(p?.qualifikation)
                ? p.qualifikation
                : 'geselle',
            taetigkeit: typeof p?.taetigkeit === 'string' ? p.taetigkeit : '',
            material: typeof p?.material === 'string' ? p.material : '',
            sonstiges: typeof p?.sonstiges === 'string' ? p.sonstiges : '',
            lv: (p?.lv === 'N') ? 'N' : 'J'
        }))
        : [createEmptyPosition()];

    const fotosArr = Array.isArray(r.fotos) ? r.fotos : [];
    const baseObj = {
        id: r.id || generateNextDocumentId(false),
        datum: r.datum || getTodayISO(),
        kunde: typeof r.kunde === 'string' ? r.kunde : '',
        projekt: typeof r.projekt === 'string' ? r.projekt : '',
        adresse: typeof r.adresse === 'string' ? r.adresse : '',
        positionen: normalizedPositions,
        fotos: fotosArr,
        cloudPhotoCount: fotosArr.length > 0 ? fotosArr.length : Number(r.cloudPhotoCount || 0),
        updatedAt: r.updatedAt || new Date().toISOString()
    };

    const rawSigs = (r.signatures && typeof r.signatures === 'object') ? r.signatures : {};
    baseObj.signatures = {
        contractor: typeof rawSigs.contractor === 'string' ? rawSigs.contractor : (typeof r.unterschriftAuftragnehmer === 'string' ? r.unterschriftAuftragnehmer : ''),
        customer: typeof rawSigs.customer === 'string' ? rawSigs.customer : (typeof r.unterschriftKunde === 'string' ? r.unterschriftKunde : ''),
        contractorPlaceDate: rawSigs.contractorPlaceDate !== undefined ? String(rawSigs.contractorPlaceDate) : buildDefaultSignaturePlaceDate('contractor', baseObj),
        customerPlaceDate: rawSigs.customerPlaceDate !== undefined ? String(rawSigs.customerPlaceDate) : buildDefaultSignaturePlaceDate('customer', baseObj)
    };

    const rawBill = (r.billing && typeof r.billing === 'object') ? r.billing : {};
	
	baseObj.calcRows = Array.isArray(r.calcRows)
        ? r.calcRows.map((row) => ({
            id: (typeof row?.id === 'string' && row.id) ? row.id : ('calc-' + Math.random().toString(36).substring(2, 9)),
            a: row?.a !== undefined ? String(row.a) : '',
            b: row?.b !== undefined ? String(row.b) : '',
            einheit: typeof row?.einheit === 'string' ? row.einheit : 'm²',
            preis: row?.preis !== undefined ? String(row.preis) : ''
        }))
        : [];
	
    baseObj.billing = {
        hourlyRate: rawBill.hourlyRate !== undefined && rawBill.hourlyRate !== '' ? Number(rawBill.hourlyRate) : Number(defBill.hourlyRate ?? 68),
        travelCost: Number(rawBill.travelCost || 0),
        travelKm: rawBill.travelKm !== undefined ? rawBill.travelKm : '',
        materialCost: Number(rawBill.materialCost || 0),
        vatRate: rawBill.vatRate !== undefined ? Number(rawBill.vatRate) : Number(defBill.vatRate ?? 19),
        rates: rawBill.rates && typeof rawBill.rates === 'object' ? { ...rawBill.rates } : undefined
    };

    return baseObj;
}

// neu ======================= Aufmass
const calcNet = roundCurrency(getCalcTotalSum(report));
    const laborNet = laborNetSum;
    const extrasNet = roundCurrency(travelCost + materialCost + calcNet);
    const totalNet = roundCurrency(laborNet + extrasNet);
    const vatAmount = roundCurrency(totalNet * (vatRate / 100));
    const totalGross = roundCurrency(totalNet + vatAmount);

    return {
        totalNetMinutes,
        decHours,
        hourlyRate,
        byQualification,
        calcNet,
        travelCost,
        materialCost,
        vatRate,
        laborNet,
        extrasNet,
        totalNet,
        vatAmount,
        totalGross
    };



function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function createEmptyPosition(defaultStart = '08:00', defaultEnd = '12:00', defaultQual = 'meister', defaultPause = 0) {
    return {
        id: 'pos-' + Math.random().toString(36).substring(2, 9),
        startzeit: defaultStart,
        endezeit: defaultEnd,
        pause: defaultPause,
        qualifikation: defaultQual,
        taetigkeit: '',
        material: '',
        sonstiges: '',
        lv: 'J'
    };
}

function extractCityFromAddress(rawAddress) {
    const txt = (rawAddress || '').trim();
    if (!txt) return '';
    const plzMatch = txt.match(/(?:D\s*-\s*)?\d{5}\s+([^,\r\n]+)/i);
    if (plzMatch && plzMatch[1]) {
        return plzMatch[1].trim();
    }
    const lines = txt.split(/[\r\n,]+/).map((s) => s.trim()).filter(Boolean);
    if (lines.length > 0) {
        const last = lines[lines.length - 1].replace(/^(?:D\s*-\s*)?\d{4,5}\s*/i, '').trim();
        return last || lines[lines.length - 1];
    }
    return '';
}

function buildDefaultSignaturePlaceDate(role, reportObj = currentReport) {
    const dateStr = formatDateGerman(reportObj?.datum || getTodayISO());
    let city = '';
    if (role === 'contractor') {
        city = extractCityFromAddress(masterData.company?.city || DEFAULT_COMPANY_DATA.city);
    } else {
        city = extractCityFromAddress(reportObj?.adresse || '');
        if (!city) {
            city = extractCityFromAddress(masterData.company?.city || DEFAULT_COMPANY_DATA.city);
        }
    }
    return city ? `${city}, ${dateStr}` : dateStr;
}

function createEmptyReport(consumeNumber = true) {
    const defBill = masterData.billing || DEFAULT_BILLING_DATA;
    return {
        id: generateNextDocumentId(consumeNumber),
        kunde: '',
        adresse: '',
        projekt: '',
        datum: getTodayISO(),
        updatedAt: new Date().toISOString(),
        positionen: [createEmptyPosition('07:30', '12:00')],
        fotos: [],
        billing: {
            hourlyRate: Number(defBill.hourlyRate ?? 68),
            travelCost: 0,
            travelKm: '',
            materialCost: 0,
            vatRate: Number(defBill.vatRate ?? 19)
        },
        signatures: {
            contractor: '',
            customer: '',
            contractorPlaceDate: buildDefaultSignaturePlaceDate('contractor', { datum: getTodayISO() }),
            customerPlaceDate: buildDefaultSignaturePlaceDate('customer', { datum: getTodayISO(), adresse: '' })
        }
    };
}

function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const styles = {
        success: 'bg-slate-900 text-white border-slate-800',
        info: 'bg-brand-600 text-white border-brand-700',
        warning: 'bg-amber-600 text-white border-amber-700',
        error: 'bg-rose-600 text-white border-rose-700'
    };
    toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl shadow-lg border text-xs sm:text-sm font-medium transform translate-y-2 opacity-0 transition-all duration-200 ${styles[type] || styles.success}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));
    setTimeout(() => {
        toast.classList.add('translate-y-2', 'opacity-0');
        setTimeout(() => toast.remove(), 220);
    }, 3000);
}

function showConfirmDialog({ title, message, confirmText = 'Bestätigen', confirmColor = 'rose' }) {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        const btnOk = document.getElementById('confirm-ok-btn');
        const btnCancel = document.getElementById('confirm-cancel-btn');

        btnOk.textContent = confirmText;
        btnOk.className = confirmColor === 'brand'
            ? 'px-4 py-2 rounded-xl text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 transition-soft'
            : 'px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-soft';

        modal.classList.remove('hidden');
        modal.classList.add('flex');

        const cleanup = (res) => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            btnOk.removeEventListener('click', onOk);
            btnCancel.removeEventListener('click', onCancel);
            resolve(res);
        };
        const onOk = () => cleanup(true);
        const onCancel = () => cleanup(false);
        btnOk.addEventListener('click', onOk);
        btnCancel.addEventListener('click', onCancel);
    });
}

function syncReportToMasterData() {
    let changed = false;
    const custName = (currentReport.kunde || '').trim();
    const custAddr = (currentReport.adresse || '').trim();
    const projName = (currentReport.projekt || '').trim();

    if (custName) {
        const existingCust = masterData.customers.find(
            (c) => c.name.toLowerCase() === custName.toLowerCase()
        );
        if (!existingCust) {
            masterData.customers.unshift({
                id: 'cust-' + Date.now().toString(36),
                name: custName,
                address: custAddr,
                defaultProject: projName,
                note: ''
            });
            changed = true;
        } else if (!existingCust.address && custAddr) {
            existingCust.address = custAddr;
            changed = true;
        }
    }

    if (projName) {
        const existingProj = masterData.projects.find(
            (p) => p.name.toLowerCase() === projName.toLowerCase()
        );
        if (!existingProj) {
            masterData.projects.unshift({
                id: 'proj-' + Date.now().toString(36),
                name: projName,
                customerName: custName,
                address: custAddr
            });
            changed = true;
        }
    }

    if (changed) {
        saveMasterData();
    }
}

function learnAutocompleteTerms() {
    const addUnique = (arr, val, max = 30) => {
        const clean = (val || '').trim();
        if (!clean || clean.length < 2) return;
        const idx = arr.findIndex((item) => item.toLowerCase() === clean.toLowerCase());
        if (idx > -1) arr.splice(idx, 1);
        arr.unshift(clean);
        if (arr.length > max) arr.length = max;
    };

    addUnique(savedTerms.kunden, currentReport.kunde);
    addUnique(savedTerms.projekte, currentReport.projekt);
    currentReport.positionen.forEach((p) => {
        addUnique(savedTerms.taetigkeiten, p.taetigkeit, 35);
        addUnique(savedTerms.materialien, p.material, 35);
    });

    try { localStorage.setItem(STORAGE_KEY_HISTORY_TERMS, JSON.stringify(savedTerms)); } catch (e) {}
    syncReportToMasterData();
    renderDatalists();
}

function renderDatalists() {
    const fillList = (id, items) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = items.map((item) => `<option value="${escapeHtml(item)}"></option>`).join('');
    };

    const allCustomers = Array.from(new Set([
        ...masterData.customers.map((c) => c.name),
        ...savedTerms.kunden
    ]));

    const currentCustLower = (currentReport?.kunde || '').trim().toLowerCase();
    const matchingProjects = masterData.projects
        .filter((p) => !currentCustLower || !p.customerName || p.customerName.toLowerCase() === currentCustLower)
        .map((p) => p.name);

    const allProjects = Array.from(new Set([
        ...matchingProjects,
        ...masterData.projects.map((p) => p.name),
        ...savedTerms.projekte
    ]));

    fillList('list-kunden', allCustomers);
    fillList('list-projekte', allProjects);
    fillList('list-taetigkeiten', savedTerms.taetigkeiten);
    fillList('list-materialien', savedTerms.materialien);
}

function tryAutoFillFromCustomer(customerName) {
    const clean = (customerName || '').trim().toLowerCase();
    if (!clean) return;
    const found = masterData.customers.find((c) => c.name.toLowerCase() === clean);
    if (!found) return;

    let filledSomething = false;
    if (found.address && !currentReport.adresse.trim()) {
        currentReport.adresse = found.address;
        elAdresse.value = found.address;
        autoResizeField(elAdresse);
        filledSomething = true;
    }
    if (found.defaultProject && !currentReport.projekt.trim()) {
        currentReport.projekt = found.defaultProject;
        elProjekt.value = found.defaultProject;
        filledSomething = true;
    }
    if (found.hourlyRate !== undefined && found.hourlyRate !== '' && !isNaN(Number(found.hourlyRate))) {
        if (!currentReport.billing) currentReport.billing = {};
        currentReport.billing.hourlyRate = Number(found.hourlyRate);
        renderBillingFields();
        updateTotals();
        filledSomething = true;
    }
    if (filledSomething) {
        if (currentReport.signatures) {
            currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
            renderSignatures();
        }
        syncHeaderPrintMirrors();
        saveDraft();
        applyHeaderCollapseState();
        showToast(`Stammdaten für „${found.name}“ übernommen.`, 'info');
    }
}

function tryAutoFillFromProject(projectName) {
    const clean = (projectName || '').trim().toLowerCase();
    if (!clean) return;
    const found = masterData.projects.find((p) => p.name.toLowerCase() === clean);
    if (!found) return;

    let filledSomething = false;
    if (found.customerName && !currentReport.kunde.trim()) {
        currentReport.kunde = found.customerName;
        elKunde.value = found.customerName;
        filledSomething = true;
    }
    if (found.address && !currentReport.adresse.trim()) {
        currentReport.adresse = found.address;
        elAdresse.value = found.address;
        autoResizeField(elAdresse);
        filledSomething = true;
    } else if (!currentReport.adresse.trim() && found.customerName) {
        const cust = masterData.customers.find((c) => c.name.toLowerCase() === found.customerName.toLowerCase());
        if (cust && cust.address) {
            currentReport.adresse = cust.address;
            elAdresse.value = cust.address;
            autoResizeField(elAdresse);
            filledSomething = true;
        }
    }
    if (filledSomething) {
        if (currentReport.signatures) {
            currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
            renderSignatures();
        }
        syncHeaderPrintMirrors();
        saveDraft();
        applyHeaderCollapseState();
        showToast(`Projektdaten für „${found.name}“ ergänzt.`, 'info');
    }
}

function renderQuickTaskChips() {
    const container = document.getElementById('quick-task-chips');
    if (!container) return;
    container.innerHTML = DEFAULT_TASKS.map((task) => `
        <button
            type="button"
            data-quick-task="${escapeHtml(task)}"
            class="px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-transparent active:scale-95 transition-soft shrink-0"
        >
            + ${escapeHtml(task)}
        </button>
    `).join('');
}

function renderQuickMaterialChips() {
    const container = document.getElementById('quick-material-chips');
    if (!container) return;
    container.innerHTML = DEFAULT_MATERIALS.map((mat) => `
        <button
            type="button"
            data-quick-material="${escapeHtml(mat)}"
            class="px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-xl sm:rounded-lg text-xs font-medium bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300 border border-emerald-200/70 active:scale-95 transition-soft shrink-0"
        >
            + ${escapeHtml(mat)}
        </button>
    `).join('');
}

function applyViewMode() {
    const btnCards = document.getElementById('btn-view-cards');
    const btnTable = document.getElementById('btn-view-table');

    if (uiPrefs.viewMode === 'table') {
        elViewTableWrapper.classList.remove('hidden');
        elViewCardsWrapper.classList.add('hidden');

        btnTable.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-white text-brand-700 shadow-sm transition-soft';
        btnCards.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 transition-soft';
    } else {
        elViewCardsWrapper.classList.remove('hidden');
        elViewTableWrapper.classList.add('hidden');

        btnCards.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-white text-brand-700 shadow-sm transition-soft';
        btnTable.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 transition-soft';
    }
    requestAnimationFrame(() => autoResizeAllFields());
}

function applyHeaderCollapseState() {
    const body = document.getElementById('header-collapsible-body');
    const summary = document.getElementById('header-collapsed-summary');
    const chevron = document.getElementById('header-chevron-icon');

    const summaryParts = [];
    if (currentReport.kunde) summaryParts.push(currentReport.kunde);
    if (currentReport.projekt) summaryParts.push(currentReport.projekt);
    summary.textContent = summaryParts.length > 0 ? summaryParts.join(' • ') : 'Kein Kunde / Projekt eingetragen';

    if (uiPrefs.headerCollapsed) {
        body.classList.add('hidden');
        summary.classList.remove('hidden');
        chevron.setAttribute('data-lucide', 'chevron-down');
    } else {
        body.classList.remove('hidden');
        summary.classList.add('hidden');
        chevron.setAttribute('data-lucide', 'chevron-up');
        requestAnimationFrame(() => autoResizeField(elAdresse));
    }
    refreshIcons();
}

function applyQuickChipsCollapseState() {
    const box = document.getElementById('quick-chips-container');
    const btn = document.getElementById('btn-toggle-quick-chips');
    const lbl = document.getElementById('label-toggle-quick-chips');
    if (!box || !btn) return;
    const isHidden = Boolean(uiPrefs.quickChipsCollapsed);
    box.classList.toggle('hidden', isHidden);
    if (lbl) lbl.textContent = isHidden ? 'Schnell-Chips +' : 'Schnell-Chips −';
}

function applySignaturesCollapseState() {
    const body = document.getElementById('signatures-collapsible-body');
    const chevron = document.getElementById('signatures-chevron-icon');
    if (!body || !chevron) return;
    if (uiPrefs.signaturesCollapsed) {
        body.classList.add('hidden');
        chevron.setAttribute('data-lucide', 'chevron-down');
    } else {
        body.classList.remove('hidden');
        chevron.setAttribute('data-lucide', 'chevron-up');
        if (signaturePads.contractor) signaturePads.contractor.renderFromReport();
        if (signaturePads.customer) signaturePads.customer.renderFromReport();
    }
    refreshIcons();
}

function applyPhotosCollapseState() {
    const body = document.getElementById('photos-collapsible-body');
    const chevron = document.getElementById('photos-chevron-icon');
    if (!body || !chevron) return;
    if (uiPrefs.photosCollapsed) {
        body.classList.add('hidden');
        chevron.setAttribute('data-lucide', 'chevron-down');
    } else {
        body.classList.remove('hidden');
        chevron.setAttribute('data-lucide', 'chevron-up');
        requestAnimationFrame(() => autoResizeAllFields(body));
    }
    refreshIcons();
}

function updateAllCardsToggleButton() {
    const btn = document.getElementById('btn-toggle-all-cards');
    const lbl = document.getElementById('label-toggle-all-cards');
    if (!btn || !lbl) return;
    const showBtn = uiPrefs.viewMode !== 'table' && currentReport.positionen.length > 1;
    btn.classList.toggle('hidden', !showBtn);
    if (!showBtn) return;
    const allCollapsed = currentReport.positionen.every((p) => collapsedPositionIds.has(p.id));
    lbl.textContent = allCollapsed ? 'Alle auf' : 'Alle zu';
}

function renderCompanyBranding() {
    const c = masterData.company || DEFAULT_COMPANY_DATA;
    const logoHtml = c.logoDataUrl
        ? `<img src="${c.logoDataUrl}" alt="${escapeHtml(c.name)}" class="max-w-full max-h-full object-contain" />`
        : `<img src="${DEFAULT_LOGO_DATA_URL}" alt="${escapeHtml(c.name)}" class="max-w-full max-h-full object-contain" />`;

    const appLogoEl = document.getElementById('app-header-logo-container');
    if (appLogoEl) appLogoEl.innerHTML = logoHtml;

    const printLogoEl = document.getElementById('print-logo-container');
    if (printLogoEl) printLogoEl.innerHTML = logoHtml;

    const subtitleEl = document.getElementById('app-header-company-subtitle');
    if (subtitleEl) {
        const cityShort = (c.city || '').replace(/^D\s*-\s*\d+\s*/i, '').trim();
        subtitleEl.textContent = [c.name, cityShort].filter(Boolean).join(' • ');
    }

    const printName = document.getElementById('print-comp-name');
    const printAddr = document.getElementById('print-comp-address');
    const printExtra = document.getElementById('print-comp-extra');
    const printPhone = document.getElementById('print-comp-phone');
    const printMobile = document.getElementById('print-comp-mobile');
    const printEmail = document.getElementById('print-comp-email');
    const signComp = document.getElementById('sign-company-name');

    if (printName) printName.textContent = c.name || DEFAULT_COMPANY_DATA.name;
    if (printAddr) printAddr.textContent = [c.street, c.city].filter(Boolean).join(' • ');
    if (printExtra) {
        printExtra.textContent = c.extra || '';
        printExtra.classList.toggle('hidden', !c.extra);
    }
    if (printPhone) {
        printPhone.textContent = c.phone ? `Tel.: ${c.phone}` : '';
        printPhone.classList.toggle('hidden', !c.phone);
    }
    if (printMobile) {
        printMobile.textContent = c.mobile ? `Mobil: ${c.mobile}` : '';
        printMobile.classList.toggle('hidden', !c.mobile);
    }
    if (printEmail) {
        printEmail.textContent = c.email ? `E-Mail: ${c.email}` : '';
        printEmail.classList.toggle('hidden', !c.email);
    }
    if (signComp) signComp.textContent = c.name || DEFAULT_COMPANY_DATA.name;
}

function renderCompanyForm() {
    const c = masterData.company || DEFAULT_COMPANY_DATA;
    const prevBox = document.getElementById('comp-logo-preview-box');
    const resetBtn = document.getElementById('btn-reset-comp-logo');
    if (prevBox) {
        prevBox.innerHTML = c.logoDataUrl
            ? `<img src="${c.logoDataUrl}" alt="Firmenlogo" class="max-w-full max-h-full object-contain" />`
            : `<img src="${DEFAULT_LOGO_DATA_URL}" alt="Firmenlogo" class="w-11 h-11 object-contain" />`;
    }
    if (resetBtn) {
        resetBtn.classList.toggle('hidden', !c.logoDataUrl);
    }
    document.getElementById('comp-name').value = c.name || '';
    document.getElementById('comp-street').value = c.street || '';
    document.getElementById('comp-city').value = c.city || '';
    document.getElementById('comp-phone').value = c.phone || '';
    document.getElementById('comp-mobile').value = c.mobile || '';
    document.getElementById('comp-email').value = c.email || '';
    document.getElementById('comp-extra').value = c.extra || '';
}

function renderHeaderFields() {
    renderCompanyBranding();
    elKunde.value = currentReport.kunde || '';
    elAdresse.value = currentReport.adresse || '';
    elProjekt.value = currentReport.projekt || '';
    elDatum.value = currentReport.datum || getTodayISO();

    const germanDate = formatDateGerman(elDatum.value);
    elDisplayGermanDate.textContent = germanDate;
    elPrintDateDisplay.textContent = germanDate;
    elPrintIdDisplay.textContent = currentReport.id;
    elHeaderDocIdBadge.textContent = currentReport.id;

    const printPhotoId = document.getElementById('print-photo-doc-id');
    const printPhotoDate = document.getElementById('print-photo-doc-date');
    if (printPhotoId) printPhotoId.textContent = currentReport.id;
    if (printPhotoDate) printPhotoDate.textContent = germanDate;

    syncHeaderPrintMirrors();
    applyHeaderCollapseState();
    requestAnimationFrame(() => autoResizeField(elAdresse));
}

function renderBillingFields() {
    const panel = document.getElementById('billing-summary-panel');
    if (!panel) return;
    panel.classList.toggle('hidden', !uiPrefs.showPrices);

    if (!currentReport.billing) {
        const defBill = masterData.billing || DEFAULT_BILLING_DATA;
        currentReport.billing = {
            hourlyRate: Number(defBill.hourlyRate ?? 68),
            travelCost: 0,
            travelKm: '',
            materialCost: 0,
            vatRate: Number(defBill.vatRate ?? 19)
        };
    }

    const travelInp = document.getElementById('input-bill-travel');
    const kmInp = document.getElementById('input-bill-km');
    const matInp = document.getElementById('input-bill-material-cost');

    if (travelInp && document.activeElement !== travelInp) travelInp.value = currentReport.billing.travelCost || '';
    if (kmInp && document.activeElement !== kmInp) kmInp.value = currentReport.billing.travelKm || '';
    if (matInp && document.activeElement !== matInp) matInp.value = currentReport.billing.materialCost || '';
}

function updateTotals() {
    const bill = getReportBillingTotals(currentReport);
    const formatted = formatDuration(bill.totalNetMinutes);
    const count = currentReport.positionen.length;

    document.getElementById('header-pos-badge').textContent = `${count} Pos.`;
    const navPosEl = document.getElementById('nav-pos-count');
    if (navPosEl) navPosEl.textContent = String(count);
    document.getElementById('total-positions-count').textContent = count;
    document.getElementById('total-duration-hhmm').textContent = formatted.hhmm;
    document.getElementById('total-duration-decimal').textContent = `(${formatted.decimal})`;

    document.getElementById('mobile-sticky-pos').textContent = `${count} Pos.`;
    document.getElementById('mobile-sticky-hhmm').textContent = formatted.hhmm;
    document.getElementById('mobile-sticky-dec').textContent = uiPrefs.showPrices
        ? `• ${formatEuro(bill.totalGross)}`
        : `(${formatted.decimal})`;

    const laborEl = document.getElementById('bill-labor-net-display');
    const extrasEl = document.getElementById('bill-extras-net-display');
    const vatLblEl = document.getElementById('bill-vat-label');
    const vatAmtEl = document.getElementById('bill-vat-amount-display');
    const netEl = document.getElementById('bill-total-net-display');
    const grossLblEl = document.getElementById('bill-gross-header-label');
    const grossEl = document.getElementById('bill-total-gross-display');
    const line1El = document.getElementById('bill-print-breakdown-line');
    const line2El = document.getElementById('bill-print-extras-line');

    if (laborEl) laborEl.textContent = formatEuro(bill.laborNet);
    if (extrasEl) extrasEl.textContent = formatEuro(bill.extrasNet);
    if (vatLblEl) vatLblEl.textContent = `zzgl. ${bill.vatRate} % MwSt.:`;
    if (vatAmtEl) vatAmtEl.textContent = formatEuro(bill.vatAmount);
    if (netEl) netEl.textContent = formatEuro(bill.totalNet);
    if (grossLblEl) grossLblEl.textContent = bill.vatRate > 0 ? `Gesamt (inkl. ${bill.vatRate} % MwSt.)` : 'Gesamtbetrag (netto)';
    if (grossEl) grossEl.textContent = formatEuro(bill.totalGross);

    if (line1El) {
        const activeQualParts = Object.values(bill.byQualification)
            .filter((q) => q.isFlat ? q.count > 0 : q.minutes > 0)
            .map((q) => q.isFlat
                ? `${q.label}: ${q.count}× ${formatEuro(q.rate)} (${formatEuro(q.laborNet)})`
                : `${q.label}: ${q.decHours.toFixed(2).replace('.', ',')} h × ${formatEuro(q.rate)}/Std. (${formatEuro(q.laborNet)})`
            );
        line1El.textContent = activeQualParts.length > 0
            ? activeQualParts.join(' • ')
            : `Arbeitszeit gesamt: ${bill.decHours.toFixed(2).replace('.', ',')} h = ${formatEuro(bill.laborNet)}`;
    }
    if (line2El) {
        const parts = [];
        if (bill.travelCost > 0) parts.push(`Anfahrt: ${formatEuro(bill.travelCost)}`);
        if (bill.materialCost > 0) parts.push(`Materialkosten: ${formatEuro(bill.materialCost)}`);
        line2El.textContent = parts.length > 0 ? parts.join(' • ') : 'Keine zusätzlichen Anfahrts- oder Materialpauschalen';
    }
	// ====== aufmass neu
if (line2El) {
        const parts = [];
        if (bill.calcNet > 0) parts.push(`Aufmaß (A×B×Preis): ${formatEuro(bill.calcNet)}`);
        if (bill.travelCost > 0) parts.push(`Anfahrt: ${formatEuro(bill.travelCost)}`);
        if (bill.materialCost > 0) parts.push(`Materialkosten: ${formatEuro(bill.materialCost)}`);
        line2El.textContent = parts.length > 0 ? parts.join(' • ') : 'Keine zusätzlichen Anfahrts- oder Materialpauschalen';
    }	
	
	if (line2El) {
        const parts = [];
        if (bill.calcNet > 0) parts.push(`Aufmaß (A×B×Preis): ${formatEuro(bill.calcNet)}`);
        if (bill.travelCost > 0) parts.push(`Anfahrt: ${formatEuro(bill.travelCost)}`);
        if (bill.materialCost > 0) parts.push(`Materialkosten: ${formatEuro(bill.materialCost)}`);
        line2El.textContent = parts.length > 0 ? parts.join(' • ') : 'Keine zusätzlichen Anfahrts- oder Materialpauschalen';
    }
	
	
}

function updateSinglePositionDurationDisplay(index) {
    const pos = currentReport.positionen[index];
    if (!pos) return;
    if (pos.qualifikation === 'pauschale') return;
    const netMins = calculateNetMinutes(pos);
    const durObj = formatDuration(netMins);
    const overnight = isOvernightShift(pos.startzeit, pos.endezeit);

    const tableEl = document.getElementById(`table-duration-${index}`);
    if (tableEl) {
        tableEl.innerHTML = `
            <div class="font-bold text-slate-900 tabular-nums">${durObj.hhmm}</div>
            <div class="text-[11px] font-medium text-brand-700 tabular-nums">${durObj.decimal}${overnight ? ' <span class="text-amber-600 font-semibold">(+1T)</span>' : ''}</div>
        `;
    }

    const cardEl = document.getElementById(`card-duration-${index}`);
    if (cardEl) {
        cardEl.innerHTML = `
            ${durObj.hhmm} <span class="text-brand-700">(${durObj.decimal})</span>
            ${overnight ? '<span class="text-amber-600 ml-1">(+1 Tag)</span>' : ''}
        `;
    }
}

function renderPositions() {
    elTableBody.innerHTML = '';
    elViewCardsWrapper.innerHTML = '';

    if (currentReport.positionen.length === 0) {
        elTableBody.innerHTML = `
            <tr>
                <td colspan="11" class="py-10 px-4 text-center text-slate-500">
                    <p class="text-sm font-medium">Noch keine Leistungspositionen vorhanden.</p>
                    <p class="text-xs text-slate-400 mt-1">Klicken Sie auf „+ Position“, um einen Zeiteintrag hinzuzufügen.</p>
                </td>
            </tr>
        `;
        elViewCardsWrapper.innerHTML = `
            <div class="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
                <p class="text-sm font-medium">Noch keine Leistungspositionen vorhanden</p>
                <p class="text-xs text-slate-400 mt-1">Fügen Sie oben oder unten eine Position hinzu.</p>
            </div>
        `;
        updateTotals();
        return;
    }

    currentReport.positionen.forEach((pos, index) => {
        const posNumber = index + 1;
        const netMins = calculateNetMinutes(pos);
        const durObj = formatDuration(netMins);
        const overnight = isOvernightShift(pos.startzeit, pos.endezeit);
        const isFirst = index === 0;
        const isLast = index === currentReport.positionen.length - 1;
        const lvVal = (pos.lv === 'N') ? 'N' : 'J';
        const qualKey = ['meister', 'geselle', 'azubi1', 'azubi2', 'azubi3', 'azubi', 'pauschale'].includes(pos.qualifikation) ? pos.qualifikation : 'geselle';
        const isPauschale = qualKey === 'pauschale';
        const qualMeta = getQualificationMeta(qualKey);
        const qualRate = getQualificationRate(qualKey, currentReport);
        const unitSuffix = isPauschale ? ' pauschal' : '/Std.';
        const qualOptionsHtml = QUALIFICATION_LEVELS.map((q) => {
            const r = getQualificationRate(q.key, currentReport);
            const rateSuffix = uiPrefs.showPrices ? ` (${formatEuro(r)})` : '';
            return `<option value="${q.key}" ${qualKey === q.key ? 'selected' : ''}>${escapeHtml(q.label)}${escapeHtml(rateSuffix)}</option>`;
        }).join('');

        const tr = document.createElement('tr');
        tr.className = 'hover:bg-slate-50/90 transition-soft align-top';
        tr.innerHTML = `
            <td class="py-2 px-2 text-center">
                <span class="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 text-slate-800 font-bold text-xs border border-slate-200">
                    ${posNumber}
                </span>
            </td>
            <td class="py-2 px-2">
                <div class="flex items-center gap-1 no-print">
                    <input type="time" data-index="${index}" data-field="startzeit" value="${escapeHtml(pos.startzeit)}" class="pos-input w-full px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                    <button type="button" data-action="now-start" data-index="${index}" title="Aktuelle Uhrzeit als Startzeit setzen" class="px-1.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-brand-50 hover:text-brand-700 transition-soft shrink-0 no-print">Jetzt</button>
                </div>
                <div data-print-mirror="${index}-startzeit" class="hidden print-only tabular-nums font-medium">${escapeHtml(pos.startzeit || '-')}</div>
            </td>
            <td class="py-2 px-2">
                <div class="flex items-center gap-1 no-print">
                    <input type="time" data-index="${index}" data-field="endezeit" value="${escapeHtml(pos.endezeit)}" class="pos-input w-full px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                    <button type="button" data-action="now-end" data-index="${index}" title="Aktuelle Uhrzeit als Endezeit setzen" class="px-1.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-brand-50 hover:text-brand-700 transition-soft shrink-0 no-print">Jetzt</button>
                </div>
                <div data-print-mirror="${index}-endezeit" class="hidden print-only tabular-nums font-medium">${escapeHtml(pos.endezeit || '-')}</div>
            </td>
            <td class="py-2 px-2">
                <div class="no-print">
                    <input type="number" min="0" step="5" placeholder="0" data-index="${index}" data-field="pause" value="${pos.pause ? escapeHtml(String(pos.pause)) : ''}" title="Pausenzeit in Minuten" class="pos-input w-full px-2 py-1.5 text-xs sm:text-sm text-center bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                </div>
                <div data-print-mirror="${index}-pause" class="hidden print-only tabular-nums text-center font-medium">${(parseInt(pos.pause, 10) || 0) > 0 ? escapeHtml(String(parseInt(pos.pause, 10))) + ' Min.' : '-'}</div>
            </td>
            <td class="py-2 px-2">
                <div id="table-duration-${index}" class="px-2 py-1.5 rounded-lg ${isPauschale ? 'bg-emerald-50/70 border border-emerald-100' : 'bg-brand-50/70 border border-brand-100'} text-xs">
                    ${isPauschale
                        ? `<div class="font-bold text-emerald-900">Pauschale</div><div class="text-[11px] font-medium text-emerald-700">Festpreis</div>`
                        : `<div class="font-bold text-slate-900 tabular-nums">${durObj.hhmm}</div><div class="text-[11px] font-medium text-brand-700 tabular-nums">${durObj.decimal}${overnight ? ' <span class="text-amber-600 font-semibold">(+1T)</span>' : ''}</div>`
                    }
                </div>
            </td>
            <td class="py-2 px-2">
                <div class="no-print space-y-1">
                    <select data-index="${index}" data-field="qualifikation" class="pos-input w-full px-2 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${qualOptionsHtml}</select>
                    ${uiPrefs.showPrices ? `<div class="text-[11px] font-semibold text-emerald-700 px-1 tabular-nums">${formatEuro(qualRate)}${unitSuffix}</div>` : ''}
                </div>
                <div data-print-mirror="${index}-qualifikation" class="hidden print-only font-medium">${escapeHtml(qualMeta.label)}${uiPrefs.showPrices ? ` (${formatEuro(qualRate)}${unitSuffix})` : ''}</div>
            </td>
            <td class="py-2 px-2">
                <div class="relative flex items-start no-print">
                    <textarea rows="1" data-index="${index}" data-field="taetigkeit" placeholder="Ausgeführte Tätigkeit..." class="pos-input auto-grow w-full min-h-[34px] pl-2.5 pr-8 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.taetigkeit)}</textarea>
                    <button type="button" data-speech-index="${index}" data-speech-field="taetigkeit" title="Tätigkeit diktieren" class="speech-btn no-print absolute right-1 top-1 p-1 rounded-md text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-soft">
                        <i data-lucide="mic" class="w-3.5 h-3.5"></i>
                    </button>
                </div>
                <div data-print-mirror="${index}-taetigkeit" class="hidden print-only print-mirror-text">${escapeHtml(pos.taetigkeit || '-')}</div>
            </td>
            <td class="py-2 px-2">
                <div class="relative flex items-start no-print">
                    <textarea rows="1" data-index="${index}" data-field="material" placeholder="Material & Menge..." class="pos-input auto-grow w-full min-h-[34px] pl-2.5 pr-8 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.material)}</textarea>
                    <button type="button" data-speech-index="${index}" data-speech-field="material" title="Material diktieren" class="speech-btn no-print absolute right-1 top-1 p-1 rounded-md text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-soft">
                        <i data-lucide="mic" class="w-3.5 h-3.5"></i>
                    </button>
                </div>
                <div data-print-mirror="${index}-material" class="hidden print-only print-mirror-text">${escapeHtml(pos.material || '-')}</div>
            </td>
            <td class="py-2 px-2">
                <textarea rows="1" data-index="${index}" data-field="sonstiges" placeholder="Hinweise..." class="pos-input auto-grow no-print w-full min-h-[34px] px-2.5 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.sonstiges)}</textarea>
                <div data-print-mirror="${index}-sonstiges" class="hidden print-only print-mirror-text">${escapeHtml(pos.sonstiges || '-')}</div>
            </td>
            <td class="py-2 px-2 text-center align-top">
                <label class="inline-flex flex-col items-center gap-0.5 cursor-pointer select-none no-print" title="LV-Position (J = Ja, N = Nein)">
                    <input type="checkbox" data-index="${index}" data-field="lv" ${lvVal === 'J' ? 'checked' : ''} class="pos-input w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300" />
                    <span class="text-[10px] font-bold text-slate-700" data-lv-label="${index}">${lvVal}</span>
                </label>
                <div data-print-mirror="${index}-lv" class="hidden print-only text-center font-bold">${lvVal}</div>
            </td>
            <td class="py-2 px-2 text-center no-print">
                <div class="inline-flex items-center gap-0.5">
                    <button type="button" data-action="move-up" data-index="${index}" ${isFirst ? 'disabled' : ''} title="Nach oben" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-30 disabled:pointer-events-none"><i data-lucide="arrow-up" class="w-3.5 h-3.5"></i></button>
                    <button type="button" data-action="move-down" data-index="${index}" ${isLast ? 'disabled' : ''} title="Nach unten" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-30 disabled:pointer-events-none"><i data-lucide="arrow-down" class="w-3.5 h-3.5"></i></button>
                    <button type="button" data-action="duplicate" data-index="${index}" title="Position duplizieren" class="p-1.5 rounded-lg text-brand-600 hover:text-brand-800 hover:bg-brand-50"><i data-lucide="copy" class="w-3.5 h-3.5"></i></button>
                    <button type="button" data-action="delete" data-index="${index}" title="Position löschen" class="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                </div>
            </td>
        `;
        elTableBody.appendChild(tr);

        const isCardCollapsed = collapsedPositionIds.has(pos.id);
        const hasExtras = Boolean((pos.material || '').trim() || (pos.sonstiges || '').trim());
        const showExtras = hasExtras || expandedExtrasPositionIds.has(pos.id);
        const taskPreview = (pos.taetigkeit || '').trim();
        const timeRangeLabel = (pos.startzeit || pos.endezeit) ? `${pos.startzeit || '--:--'}–${pos.endezeit || '--:--'}` : '';

        const card = document.createElement('div');
        card.className = `bg-white rounded-xl border ${index === activePositionIndex ? 'border-brand-300 ring-1 ring-brand-500/15' : 'border-slate-200'} shadow-sm p-3.5 sm:p-4 space-y-3 transition-soft`;
        card.innerHTML = `
            <div class="flex items-center justify-between gap-2 ${isCardCollapsed ? '' : 'pb-2.5 border-b border-slate-100'}">
                <div data-action="toggle-card" data-index="${index}" class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
                    <span class="px-2.5 py-1 rounded-lg bg-brand-600 text-white font-bold text-xs shrink-0">Pos. ${posNumber}</span>
                    <div id="card-duration-${index}" class="text-xs font-semibold ${isPauschale ? 'text-emerald-900 bg-emerald-50 border border-emerald-200' : 'text-slate-800 bg-brand-50 border border-brand-100'} px-2 py-1 rounded-lg tabular-nums shrink-0">
                        ${isPauschale ? `Pauschale` : `${durObj.hhmm} <span class="text-brand-700">(${durObj.decimal})</span>${overnight ? '<span class="text-amber-600 ml-1">(+1T)</span>' : ''}`}
                    </div>
                    ${isCardCollapsed
                        ? `<span class="text-xs text-slate-600 truncate">${escapeHtml([timeRangeLabel, taskPreview || qualMeta.label].filter(Boolean).join(' • '))}</span>`
                        : `<span class="px-2 py-0.5 rounded-md text-xs font-semibold border truncate ${qualMeta.badgeClass}">${escapeHtml(qualMeta.label)}${uiPrefs.showPrices ? ` • ${formatEuro(qualRate)}${unitSuffix}` : ''}</span>`
                    }
                </div>
                <div class="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    ${!isCardCollapsed ? `
                        <button type="button" data-action="move-up" data-index="${index}" ${isFirst ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none" title="Nach oben"><i data-lucide="arrow-up" class="w-4 h-4"></i></button>
                        <button type="button" data-action="move-down" data-index="${index}" ${isLast ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none" title="Nach unten"><i data-lucide="arrow-down" class="w-4 h-4"></i></button>
                        <button type="button" data-action="duplicate" data-index="${index}" class="p-1.5 rounded-lg text-brand-600 hover:bg-brand-50" title="Position duplizieren"><i data-lucide="copy" class="w-4 h-4"></i></button>
                        <button type="button" data-action="delete" data-index="${index}" class="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50" title="Löschen"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    ` : ''}
                    <button type="button" data-action="toggle-card" data-index="${index}" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100" title="${isCardCollapsed ? 'Position aufklappen' : 'Position einklappen'}">
                        <i data-lucide="${isCardCollapsed ? 'chevron-down' : 'chevron-up'}" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>
            <div class="${isCardCollapsed ? 'hidden' : 'space-y-3'}">
                <div class="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div>
                            <div class="flex items-center justify-between mb-1">
                                <label class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Start</label>
                                <button type="button" data-action="now-start" data-index="${index}" class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-brand-50 text-brand-700 border border-brand-200 active:scale-95 transition-soft">Jetzt</button>
                            </div>
                            <input type="time" data-index="${index}" data-field="startzeit" value="${escapeHtml(pos.startzeit)}" class="pos-input w-full min-h-[42px] px-2.5 py-2 text-base font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                        </div>
                        <div>
                            <div class="flex items-center justify-between mb-1">
                                <label class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Ende</label>
                                <button type="button" data-action="now-end" data-index="${index}" class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-brand-50 text-brand-700 border border-brand-200 active:scale-95 transition-soft">Jetzt</button>
                            </div>
                            <input type="time" data-index="${index}" data-field="endezeit" value="${escapeHtml(pos.endezeit)}" class="pos-input w-full min-h-[42px] px-2.5 py-2 text-base font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                        </div>
                        <div class="col-span-2 sm:col-span-1">
                            <div class="flex items-center justify-between mb-1">
                                <label class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Pause (Min.)</label>
                                <div class="flex items-center gap-1">
                                    <button type="button" data-action="set-pause" data-pause-val="15" data-index="${index}" class="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-white text-slate-700 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 active:scale-95 transition-soft">15</button>
                                    <button type="button" data-action="set-pause" data-pause-val="30" data-index="${index}" class="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-white text-slate-700 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 active:scale-95 transition-soft">30</button>
                                    <button type="button" data-action="set-pause" data-pause-val="45" data-index="${index}" class="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-white text-slate-700 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 active:scale-95 transition-soft">45</button>
                                </div>
                            </div>
                            <input type="number" min="0" step="5" placeholder="0 Min." data-index="${index}" data-field="pause" value="${pos.pause ? escapeHtml(String(pos.pause)) : ''}" class="pos-input w-full min-h-[42px] px-2.5 py-2 text-base font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 tabular-nums" />
                        </div>
                    </div>
                    <div>
                        <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Qualifikation / Satz</label>
                        <select data-index="${index}" data-field="qualifikation" class="pos-input w-full min-h-[42px] px-3 py-2 text-sm font-semibold bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${qualOptionsHtml}</select>
                    </div>
                    <div class="flex items-center justify-between pt-1">
                        <label class="inline-flex items-center gap-2 px-3 py-1.5 min-h-[38px] rounded-xl bg-white border border-slate-200 cursor-pointer select-none">
                            <input type="checkbox" data-index="${index}" data-field="lv" ${lvVal === 'J' ? 'checked' : ''} class="pos-input w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300" />
                            <span class="text-xs font-semibold text-slate-700">LV: <strong data-lv-label="${index}">${lvVal}</strong></span>
                        </label>
                    </div>
                </div>
                <div>
                    <div class="flex items-center justify-between mb-1">
                        <label class="text-xs font-semibold text-slate-700">Ausgeführte Tätigkeit</label>
                        <button type="button" data-speech-index="${index}" data-speech-field="taetigkeit" class="speech-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 hover:bg-brand-100 active:scale-95 transition-soft">
                            <i data-lucide="mic" class="w-3.5 h-3.5"></i><span>Diktieren</span>
                        </button>
                    </div>
                    <textarea rows="1" data-index="${index}" data-field="taetigkeit" placeholder="Beschreibung der ausgeführten Arbeiten..." class="pos-input auto-grow w-full min-h-[42px] px-3 py-2 text-base bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.taetigkeit)}</textarea>
                </div>
                ${!showExtras ? `
                    <div class="pt-0.5">
                        <button type="button" data-action="toggle-extras" data-index="${index}" class="w-full py-2 px-3 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:text-brand-700 hover:border-brand-300 hover:bg-brand-50/40 inline-flex items-center justify-center gap-1.5 transition-soft">
                            <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-brand-600"></i><span>Material & Sonstiges ergänzen</span>
                        </button>
                    </div>
                ` : `
                    <div class="p-3 rounded-xl bg-emerald-50/35 border border-slate-200/80 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Material & Hinweise</span>
                            ${!hasExtras ? `<button type="button" data-action="toggle-extras" data-index="${index}" class="text-[11px] font-medium text-slate-500 hover:text-slate-800">Ausblenden</button>` : ''}
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <div class="flex items-center justify-between mb-1">
                                    <label class="text-xs font-semibold text-slate-600">Material</label>
                                    <button type="button" data-speech-index="${index}" data-speech-field="material" class="speech-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold text-brand-700 bg-white border border-brand-200 hover:bg-brand-50 active:scale-95 transition-soft">
                                        <i data-lucide="mic" class="w-3 h-3"></i><span>Diktieren</span>
                                    </button>
                                </div>
                                <textarea rows="1" data-index="${index}" data-field="material" placeholder="Verbrauchtes Material & Mengen..." class="pos-input auto-grow w-full min-h-[40px] px-3 py-2 text-base bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.material)}</textarea>
                            </div>
                            <div>
                                <div class="flex items-center justify-between mb-1">
                                    <label class="text-xs font-semibold text-slate-600">Sonstiges</label>
                                    <button type="button" data-speech-index="${index}" data-speech-field="sonstiges" class="speech-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 active:scale-95 transition-soft">
                                        <i data-lucide="mic" class="w-3 h-3"></i><span>Diktieren</span>
                                    </button>
                                </div>
                                <textarea rows="1" data-index="${index}" data-field="sonstiges" placeholder="Bemerkungen, Anfahrt, Zuschläge..." class="pos-input auto-grow w-full min-h-[40px] px-3 py-2 text-base bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(pos.sonstiges)}</textarea>
                            </div>
                        </div>
                    </div>
                `}
            </div>
        `;
        elViewCardsWrapper.appendChild(card);
    });

    updateTotals();
    updateAllCardsToggleButton();
    refreshIcons();
    requestAnimationFrame(() => autoResizeAllFields());
}

function handlePositionInput(e) {
    const target = e.target;
    if (!target.classList.contains('pos-input')) return;

    const index = parseInt(target.dataset.index, 10);
    const field = target.dataset.field;
    if (isNaN(index) || !field || !currentReport.positionen[index]) return;

    activePositionIndex = index;

    if (field === 'lv') {
        const newLv = target.checked ? 'J' : 'N';
        currentReport.positionen[index].lv = newLv;

        document.querySelectorAll(`.pos-input[data-index="${index}"][data-field="lv"]`).forEach((inp) => {
            if (inp !== target) inp.checked = target.checked;
        });
        document.querySelectorAll(`[data-lv-label="${index}"]`).forEach((lbl) => {
            lbl.textContent = newLv;
        });
        const lvMirror = document.querySelector(`[data-print-mirror="${index}-lv"]`);
        if (lvMirror) lvMirror.textContent = newLv;

        saveDraft();
        return;
    }

    currentReport.positionen[index][field] = target.value;
    if (target.tagName === 'TEXTAREA') {
        autoResizeField(target);
    }

    if (field === 'pause') {
        currentReport.positionen[index].pause = Math.max(0, parseInt(target.value, 10) || 0);
    }

    const mirrorEl = document.querySelector(`[data-print-mirror="${index}-${field}"]`);
    if (mirrorEl) {
        if (field === 'qualifikation') {
            const qMeta = getQualificationMeta(target.value);
            const qRate = getQualificationRate(target.value, currentReport);
            const uSuffix = target.value === 'pauschale' ? ' pauschal' : '/Std.';
            mirrorEl.textContent = `${qMeta.label}${uiPrefs.showPrices ? ` (${formatEuro(qRate)}${uSuffix})` : ''}`;
        } else if (field === 'pause') {
            const pVal = parseInt(target.value, 10) || 0;
            mirrorEl.textContent = pVal > 0 ? `${pVal} Min.` : '-';
        } else {
            mirrorEl.textContent = (target.value || '').trim() || '-';
        }
    }

    saveDraft();

    if (field === 'qualifikation') {
        if (target.value === 'pauschale') {
            currentReport.positionen[index].startzeit = '';
            currentReport.positionen[index].endezeit = '';
            currentReport.positionen[index].pause = 0;
        } else if (!currentReport.positionen[index].startzeit && !currentReport.positionen[index].endezeit) {
            currentReport.positionen[index].startzeit = '07:30';
            currentReport.positionen[index].endezeit = '12:00';
        }
        saveDraft();
        renderPositions();
        return;
    }

    document.querySelectorAll(`.pos-input[data-index="${index}"][data-field="${field}"]`).forEach((inp) => {
        if (inp !== target) {
            inp.value = target.value;
            if (inp.tagName === 'TEXTAREA') autoResizeField(inp);
        }
    });

    if (field === 'startzeit' || field === 'endezeit' || field === 'pause') {
        updateSinglePositionDurationDisplay(index);
        updateTotals();
    }
}

async function handlePositionClick(e) {
    const inp = e.target.closest('.pos-input');
    if (inp && inp.dataset.index !== undefined) {
        activePositionIndex = parseInt(inp.dataset.index, 10);
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const index = parseInt(btn.dataset.index, 10);
    if (isNaN(index) || !currentReport.positionen[index]) return;

    activePositionIndex = index;

    if (action === 'now-start') {
        currentReport.positionen[index].startzeit = getCurrentHHMM();
        saveDraft();
        renderPositions();
    } else if (action === 'now-end') {
        currentReport.positionen[index].endezeit = getCurrentHHMM();
        saveDraft();
        renderPositions();
    } else if (action === 'toggle-card') {
        const posId = currentReport.positionen[index].id;
        if (collapsedPositionIds.has(posId)) {
            collapsedPositionIds.delete(posId);
        } else {
            collapsedPositionIds.add(posId);
        }
        renderPositions();
    } else if (action === 'toggle-extras') {
        const posId = currentReport.positionen[index].id;
        if (expandedExtrasPositionIds.has(posId)) {
            expandedExtrasPositionIds.delete(posId);
        } else {
            expandedExtrasPositionIds.add(posId);
        }
        renderPositions();
    } else if (action === 'set-pause') {
        const pVal = Math.max(0, parseInt(btn.dataset.pauseVal, 10) || 0);
        currentReport.positionen[index].pause = currentReport.positionen[index].pause === pVal ? 0 : pVal;
        saveDraft();
        renderPositions();
    } else if (action === 'move-up' && index > 0) {
        [currentReport.positionen[index - 1], currentReport.positionen[index]] = [currentReport.positionen[index], currentReport.positionen[index - 1]];
        saveDraft();
        renderPositions();
    } else if (action === 'move-down' && index < currentReport.positionen.length - 1) {
        [currentReport.positionen[index + 1], currentReport.positionen[index]] = [currentReport.positionen[index], currentReport.positionen[index + 1]];
        saveDraft();
        renderPositions();
    } else if (action === 'duplicate') {
        const original = currentReport.positionen[index];
        const duplicated = { ...original, id: 'pos-' + Math.random().toString(36).substring(2, 9) };
        currentReport.positionen.splice(index + 1, 0, duplicated);
        activePositionIndex = index + 1;
        saveDraft();
        renderPositions();
        showToast(`Position ${index + 1} dupliziert.`, 'success');
    } else if (action === 'delete') {
        const pos = currentReport.positionen[index];
        const hasData = (pos.taetigkeit || '').trim() || (pos.material || '').trim() || (pos.sonstiges || '').trim();
        if (hasData) {
            const ok = await showConfirmDialog({
                title: `Position ${index + 1} löschen?`,
                message: 'Diese Position enthält bereits Eingaben. Wirklich entfernen?',
                confirmText: 'Löschen'
            });
            if (!ok) return;
        }
        currentReport.positionen.splice(index, 1);
        activePositionIndex = Math.max(0, currentReport.positionen.length - 1);
        saveDraft();
        renderPositions();
        showToast(`Position ${index + 1} entfernt.`, 'info');
    }
}

function addNewPosition(customPos = null) {
    if (customPos) {
        currentReport.positionen.push(customPos);
    } else {
        let nextStart = '07:30';
        let nextEnd = '12:00';
        let nextQual = 'geselle';
        if (currentReport.positionen.length > 0) {
            const last = currentReport.positionen[currentReport.positionen.length - 1];
            if (last.qualifikation) nextQual = last.qualifikation;
            if (last.endezeit) {
                nextStart = last.endezeit;
                const [h, m] = last.endezeit.split(':').map(Number);
                if (!isNaN(h) && !isNaN(m)) {
                    nextEnd = `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                }
            }
        }
        currentReport.positionen.push(createEmptyPosition(nextStart, nextEnd, nextQual));
    }
    if (currentReport.positionen.length > 1) {
        currentReport.positionen.slice(0, -1).forEach((p) => collapsedPositionIds.add(p.id));
    }
    activePositionIndex = currentReport.positionen.length - 1;
    collapsedPositionIds.delete(currentReport.positionen[activePositionIndex].id);
    saveDraft();
    renderPositions();
}

function renderCustomerMasterList(query = '') {
    const listEl = document.getElementById('md-customer-list');
    if (!listEl) return;
    const q = (query || '').trim().toLowerCase();
    const filtered = masterData.customers.filter((c) => {
        if (!q) return true;
        return (
            c.name.toLowerCase().includes(q) ||
            (c.address && c.address.toLowerCase().includes(q)) ||
            (c.defaultProject && c.defaultProject.toLowerCase().includes(q)) ||
            (c.note && c.note.toLowerCase().includes(q))
        );
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="bg-white rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">Keine Kunden im Stamm hinterlegt. Lege oben einen Kunden an oder speichere einen Stundenzettel.</div>`;
        return;
    }

    listEl.innerHTML = filtered.map((c) => `
        <div class="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
                <div class="font-bold text-sm text-slate-900 break-words">${escapeHtml(c.name)}</div>
                ${c.address ? `<div class="text-xs text-slate-600 whitespace-pre-wrap break-words mt-0.5"><i data-lucide="map-pin" class="w-3 h-3 inline mr-1 text-slate-400"></i>${escapeHtml(c.address)}</div>` : ''}
                <div class="flex flex-wrap gap-2 mt-1">
                    ${c.defaultProject ? `<span class="px-2 py-0.5 rounded text-[11px] font-medium bg-brand-50 text-brand-700 border border-brand-100">Projekt: ${escapeHtml(c.defaultProject)}</span>` : ''}
                    ${c.hourlyRate !== undefined && c.hourlyRate !== '' ? `<span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">${formatEuro(c.hourlyRate)}/Std.</span>` : ''}
                    ${c.note ? `<span class="text-[11px] text-slate-400 break-words">${escapeHtml(c.note)}</span>` : ''}
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-md-cust-action="use" data-id="${escapeHtml(c.id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700" title="Kunde und Adresse in aktuellen Nachweis übernehmen">Übernehmen</button>
                <button type="button" data-md-cust-action="edit" data-id="${escapeHtml(c.id)}" class="p-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200" title="Bearbeiten"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                <button type="button" data-md-cust-action="delete" data-id="${escapeHtml(c.id)}" class="p-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100" title="Löschen"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
        </div>
    `).join('');
    refreshIcons();
}

function renderProjectMasterList(query = '') {
    const listEl = document.getElementById('md-project-list');
    if (!listEl) return;
    const q = (query || '').trim().toLowerCase();
    const filtered = masterData.projects.filter((p) => {
        if (!q) return true;
        return (
            p.name.toLowerCase().includes(q) ||
            (p.customerName && p.customerName.toLowerCase().includes(q)) ||
            (p.address && p.address.toLowerCase().includes(q))
        );
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="bg-white rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">Keine Projekte im Stamm hinterlegt.</div>`;
        return;
    }

    listEl.innerHTML = filtered.map((p) => `
        <div class="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
                <div class="font-bold text-sm text-slate-900 break-words">${escapeHtml(p.name)}</div>
                <div class="text-xs text-slate-500 whitespace-pre-wrap break-words mt-0.5">
                    ${p.customerName ? `Kunde: <strong class="text-slate-700">${escapeHtml(p.customerName)}</strong>` : 'Kein Kunde zugeordnet'}
                    ${p.address ? ` • ${escapeHtml(p.address)}` : ''}
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-md-proj-action="use" data-id="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700" title="Projekt (und zugeordneten Kunden) übernehmen">Übernehmen</button>
                <button type="button" data-md-proj-action="edit" data-id="${escapeHtml(p.id)}" class="p-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200" title="Bearbeiten"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                <button type="button" data-md-proj-action="delete" data-id="${escapeHtml(p.id)}" class="p-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100" title="Löschen"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
        </div>
    `).join('');
    refreshIcons();
}

function renderNumberingSettings() {
    document.getElementById('num-prefix').value = masterData.numbering.prefix;
    document.getElementById('num-next').value = masterData.numbering.nextNumber;
    document.getElementById('num-pad').value = String(masterData.numbering.padLength);
    updateNumberingPreview();
}

function updateNumberingPreview() {
    const prefix = document.getElementById('num-prefix').value;
    const next = document.getElementById('num-next').value;
    const pad = document.getElementById('num-pad').value;
    document.getElementById('num-preview').textContent = formatDocNumber(prefix, next, pad);
}

function updateArchiveBadge() {
    document.getElementById('history-badge').textContent = savedReports.length;
    const mobHistBadge = document.getElementById('mobile-history-badge');
    if (mobHistBadge) mobHistBadge.textContent = savedReports.length;
    document.getElementById('history-count').textContent = `${savedReports.length} ${savedReports.length === 1 ? 'Nachweis' : 'Nachweise'} gespeichert`;

    const badge = document.getElementById('save-status-badge');
    if (badge) {
        const isSaved = savedReports.some((r) => r.id === currentReport.id);
        const isDirty = isSaved && isReportDirtyComparedToSaved(currentReport);
        if (isDirty) {
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Ungespeicherte Änderungen`;
            badge.className = 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200';
        } else if (isSaved) {
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-brand-600"></span> Gespeichert`;
            badge.className = 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-brand-50 text-brand-700 border border-brand-200';
        } else {
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Entwurf`;
            badge.className = 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200';
        }
    }
}

async function saveCurrentReport() {
    const hasAnyContent =
        (currentReport.kunde || '').trim() ||
        (currentReport.projekt || '').trim() ||
        (currentReport.adresse || '').trim() ||
        (Array.isArray(currentReport.fotos) && currentReport.fotos.length > 0) ||
        (currentReport.positionen || []).some((p) => (p.taetigkeit || '').trim() || (p.material || '').trim() || (p.sonstiges || '').trim());

    if (!hasAnyContent) {
        showToast('Bitte zuerst mindestens einen Kunden oder eine Tätigkeit eintragen.', 'warning');
        return;
    }

    learnAutocompleteTerms();
    const clone = JSON.parse(JSON.stringify(currentReport));
    clone.fotos = Array.isArray(clone.fotos) ? clone.fotos : [];
    const syncedCount = clone.fotos.filter((p) => p && p.cloudSynced).length;
    clone.cloudPhotoCount = clone.fotos.length > 0 ? syncedCount : Number(clone.cloudPhotoCount || 0);
    currentReport.cloudPhotoCount = clone.cloudPhotoCount;
    clone.updatedAt = new Date().toISOString();

    const idx = savedReports.findIndex((r) => r.id === clone.id);
    if (idx >= 0) {
        const existing = savedReports[idx];
        const oldCust = (existing.kunde || '').trim().toLowerCase();
        const newCust = (clone.kunde || '').trim().toLowerCase();
        const oldDate = existing.datum || '';
        const newDate = clone.datum || '';

        if ((oldCust && newCust && oldCust !== newCust) || (oldDate && newDate && oldDate !== newDate && oldCust !== newCust)) {
            const overwrite = await showConfirmDialog({
                title: `Belegnummer „${clone.id}“ bereits vergeben`,
                message: `Im Archiv existiert bereits ein Nachweis mit dieser Beleg-Nr. für „${existing.kunde || 'Unbekannt'}“ (${formatDateGerman(existing.datum)}). Möchten Sie diesen überschreiben? (Abbrechen = automatisch neue freie Beleg-Nr. vergeben)`,
                confirmText: 'Bestehenden überschreiben',
                confirmColor: 'rose'
            });
            if (!overwrite) {
                const freshId = generateNextDocumentId(true);
                currentReport.id = freshId;
                clone.id = freshId;
                renderHeaderFields();
                savedReports.unshift(clone);
            } else {
                savedReports[idx] = clone;
            }
        } else {
            savedReports[idx] = clone;
        }
    } else {
        while (savedReports.some((r) => r.id === clone.id)) {
            const freshId = generateNextDocumentId(true);
            currentReport.id = freshId;
            clone.id = freshId;
            renderHeaderFields();
        }
        savedReports.unshift(clone);
    }

    try {
        await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
    } catch (e) {
        showToast('Fehler beim Speichern im IndexedDB-Archiv.', 'error');
        return;
    }
    await saveDraft();
    updateArchiveBadge();
    updateStorageQuotaUI();
    if (window.Cloud?.pushReport) {
        window.Cloud.pushReport(clone);
    }
    showToast(`Leistungsnachweis (${clone.id}) gespeichert!`, 'success');
}

async function startNewReport() {
    const hasContent =
        currentReport.kunde.trim() ||
        currentReport.projekt.trim() ||
        currentReport.adresse.trim() ||
        (currentReport.fotos && currentReport.fotos.length > 0) ||
        currentReport.positionen.some((p) => p.taetigkeit.trim() || p.material.trim() || p.sonstiges.trim());

    if (hasContent) {
        const ok = await showConfirmDialog({
            title: 'Neuen Leistungsnachweis starten?',
            message: 'Nicht gespeicherte Änderungen am aktuellen Entwurf werden verworfen.',
            confirmText: 'Neu starten',
            confirmColor: 'brand'
        });
        if (!ok) return;
    }

    signatureEditMode.contractor = false;
    signatureEditMode.customer = false;
    currentReport = createEmptyReport(true);
    activePositionIndex = 0;
    await saveDraft();
    renderHeaderFields();
    applyQuickChipsCollapseState();
    applySignaturesCollapseState();
    applyPhotosCollapseState();
    renderBillingFields();
    if (currentReport.fotos.length > 0 && uiPrefs.photosCollapsed) {
        uiPrefs.photosCollapsed = false;
        applyPhotosCollapseState();
    }
    renderPositions();
    renderPhotos();
    renderSignatures();
    updateArchiveBadge();
    showToast(`Neuer Nachweis (${currentReport.id}) angelegt.`, 'info');
}

function renderHistoryList(query = '') {
    const listEl = document.getElementById('history-list');
    const countEl = document.getElementById('history-filtered-count');
    const hoursEl = document.getElementById('history-filtered-hours');
    if (!listEl) return;
    const q = query.trim().toLowerCase();
    const currentMonthPrefix = getTodayISO().slice(0, 7);

    document.querySelectorAll('#history-filter-chips .hist-filter-chip').forEach((chip) => {
        const isActive = chip.dataset.histFilter === activeHistoryFilter;
        chip.className = isActive
            ? 'hist-filter-chip px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand-600 text-white border border-brand-600 shrink-0 transition-soft'
            : 'hist-filter-chip px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/70 shrink-0 transition-soft';
    });

    const filtered = savedReports.filter((r) => {
        const hasCustomerSig = Boolean(r.signatures && r.signatures.customer);
        const photoCount = (Array.isArray(r.fotos) && r.fotos.length > 0) ? r.fotos.length : Number(r.cloudPhotoCount || 0);

        if (activeHistoryFilter === 'unsigned' && hasCustomerSig) return false;
        if (activeHistoryFilter === 'signed' && !hasCustomerSig) return false;
        if (activeHistoryFilter === 'photos' && photoCount === 0) return false;
        if (activeHistoryFilter === 'month' && !(r.datum || '').startsWith(currentMonthPrefix)) return false;

        if (!q) return true;
        return (
            (r.kunde && r.kunde.toLowerCase().includes(q)) ||
            (r.projekt && r.projekt.toLowerCase().includes(q)) ||
            (r.id && r.id.toLowerCase().includes(q)) ||
            formatDateGerman(r.datum).includes(q)
        );
    });

    let filteredTotalMins = 0;
    filtered.forEach((rep) => {
        (rep.positionen || []).forEach((p) => {
            const m = calculateNetMinutes(p);
            if (m !== null && m > 0) filteredTotalMins += m;
        });
    });
    const filteredDur = formatDuration(filteredTotalMins);
    if (countEl) {
        countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'Nachweis' : 'Nachweise'}${filtered.length !== savedReports.length ? ` (von ${savedReports.length})` : ''}`;
    }
    if (hoursEl) {
        hoursEl.textContent = `Gesamt: ${filteredDur.hhmm} Std. (${filteredDur.decimal})`;
    }

    if (filtered.length === 0) {
        listEl.innerHTML = `
            <div class="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
                <p class="text-sm font-semibold text-slate-700">Keine passenden Nachweise gefunden</p>
                <p class="text-xs text-slate-400 mt-1">Passen Sie Suchbegriff oder Filter oben an, oder speichern Sie einen neuen Nachweis.</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = filtered.map((rep) => {
        let totalMins = 0;
        (rep.positionen || []).forEach((p) => {
            const m = calculateNetMinutes(p);
            if (m !== null && m > 0) totalMins += m;
        });
        const dur = formatDuration(totalMins);
        const isCurrent = rep.id === currentReport.id;
        const localPhotoCount = Array.isArray(rep.fotos) ? rep.fotos.length : 0;
        const photoCount = localPhotoCount > 0 ? localPhotoCount : Number(rep.cloudPhotoCount || 0);
        const isCloudOnlyPhotos = localPhotoCount === 0 && photoCount > 0;
        const hasCustomerSig = Boolean(rep.signatures && rep.signatures.customer);

        const sigBadge = hasCustomerSig
            ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200" title="Vom Kunden unterschrieben">Kunde ✓</span>`
            : `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200" title="Kundenunterschrift fehlt noch">Offen</span>`;

        return `
            <div class="bg-white rounded-xl border ${isCurrent ? 'border-brand-400 ring-2 ring-brand-500/15' : 'border-slate-200'} p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">${escapeHtml(formatDateGerman(rep.datum))}</span>
                        <span class="text-[11px] font-mono font-semibold text-brand-700">${escapeHtml(rep.id)}</span>
                        ${sigBadge}
                        ${photoCount > 0 ? `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium ${isCloudOnlyPhotos ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-600'}" title="${isCloudOnlyPhotos ? 'Fotos nur in der Cloud – werden beim Laden abgerufen' : `${photoCount} Foto(s)`}"><i data-lucide="camera" class="w-3 h-3"></i>${photoCount}${isCloudOnlyPhotos ? ' (Cloud)' : ''}</span>` : ''}
                    </div>
                    <div class="font-bold text-sm text-slate-900 break-words mt-1">
                        ${rep.kunde ? escapeHtml(rep.kunde) : '<span class="italic font-normal text-slate-400">Ohne Kundenname</span>'}
                    </div>
                    <div class="text-xs text-slate-500 break-words mt-0.5">
                        ${rep.projekt ? `${escapeHtml(rep.projekt)} • ` : ''}${(rep.positionen || []).length} Pos. • <strong class="text-brand-700">${dur.hhmm} (${dur.decimal})</strong>
                    </div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <button type="button" data-hist-action="load" data-id="${escapeHtml(rep.id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 transition-soft">Laden</button>
                    <button type="button" data-hist-action="export" data-id="${escapeHtml(rep.id)}" title="Laden &amp; Ausgabe-Center öffnen" class="p-1.5 rounded-lg text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 transition-soft"><i data-lucide="send" class="w-4 h-4"></i></button>
                    <button type="button" data-hist-action="duplicate" data-id="${escapeHtml(rep.id)}" title="Mit neuer Belegnummer duplizieren" class="p-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200 transition-soft"><i data-lucide="copy" class="w-4 h-4"></i></button>
                    <button type="button" data-hist-action="delete" data-id="${escapeHtml(rep.id)}" title="Löschen" class="p-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 transition-soft"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>
            </div>
        `;
    }).join('');
    refreshIcons();
}

// =========================================================================
// SPRACHEINGABE (WEB SPEECH API)
// =========================================================================
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let activeRecognition = null;
let activeSpeechBtn = null;

function stopActiveSpeech() {
    if (activeRecognition) {
        try { activeRecognition.stop(); } catch (e) {}
        activeRecognition = null;
    }
    if (activeSpeechBtn) {
        activeSpeechBtn.classList.remove('bg-rose-100', 'text-rose-700', 'border-rose-300', 'animate-pulse');
        activeSpeechBtn = null;
    }
}

function startSpeechForField(posIndex, fieldName, buttonEl) {
    if (!SpeechRecognition) {
        showToast('Spracheingabe wird von diesem Browser nicht unterstützt.', 'warning');
        return;
    }
    if (activeSpeechBtn === buttonEl) {
        stopActiveSpeech();
        return;
    }
    stopActiveSpeech();

    const recognition = new SpeechRecognition();
    recognition.lang = 'de-DE';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    activeRecognition = recognition;
    activeSpeechBtn = buttonEl;
    buttonEl.classList.add('bg-rose-100', 'text-rose-700', 'border-rose-300', 'animate-pulse');
    showToast('Bitte jetzt sprechen...', 'info');

    recognition.onresult = (event) => {
        let finalTranscript = '';
        for (let i = event.resultIndex || 0; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
                finalTranscript += event.results[i][0].transcript;
            }
        }
        if (!finalTranscript && event.results[0]?.[0]?.transcript) {
            finalTranscript = event.results[0][0].transcript;
        }
        if (finalTranscript && currentReport.positionen[posIndex]) {
            const prev = currentReport.positionen[posIndex][fieldName] || '';
            const sep = prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : '';
            currentReport.positionen[posIndex][fieldName] = prev + sep + finalTranscript.trim();
            saveDraft();
            renderPositions();
            showToast('Spracheingabe übernommen.', 'success');
        }
    };

    recognition.onerror = (event) => {
        if (event.error === 'no-speech') {
            showToast('Keine Sprache erkannt.', 'info');
        } else if (event.error !== 'aborted') {
            showToast('Mikrofon-Fehler oder keine Berechtigung.', 'error');
        }
        stopActiveSpeech();
    };

    recognition.onend = () => stopActiveSpeech();

    try {
        recognition.start();
    } catch (e) {
        console.warn('SpeechRecognition Startfehler:', e);
        showToast('Spracheingabe konnte nicht gestartet werden.', 'error');
        stopActiveSpeech();
    }
}

function renderMasterDataUI() {
    const custCountEl = document.getElementById('md-count-customers');
    const projCountEl = document.getElementById('md-count-projects');
    if (custCountEl) custCountEl.textContent = String((masterData.customers || []).length);
    if (projCountEl) projCountEl.textContent = String((masterData.projects || []).length);

    if (typeof renderCustomerMasterList === 'function') {
        renderCustomerMasterList(document.getElementById('md-cust-search')?.value || '');
    }
    if (typeof renderProjectMasterList === 'function') {
        renderProjectMasterList(document.getElementById('md-proj-search')?.value || '');
    }
    if (typeof renderCompanyForm === 'function') {
        renderCompanyForm();
    }
    if (typeof renderNumberingSettings === 'function') {
        renderNumberingSettings();
    }

    const b = masterData.billing || DEFAULT_BILLING_DATA;
    const r = b.rates || DEFAULT_BILLING_DATA.rates;
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val ?? '';
    };
    setVal('bill-rate-meister', r.meister ?? 60);
    setVal('bill-rate-geselle', r.geselle ?? b.hourlyRate ?? 50);
    setVal('bill-rate-azubi1', r.azubi1 ?? r.azubi ?? 30);
    setVal('bill-rate-azubi2', r.azubi2 ?? r.azubi ?? 36);
    setVal('bill-rate-azubi3', r.azubi3 ?? r.azubi ?? 42);
    setVal('bill-rate-azubi', r.azubi ?? 42);
    setVal('bill-rate-pauschale', r.pauschale ?? 25);
    setVal('bill-vat-rate', b.vatRate ?? 19);
    setVal('bill-travel-flat', b.travelFlat ?? 25);
    setVal('bill-km-rate', b.kmRate ?? 0.5);
}

function openMasterDataDrawer(defaultTab = 'customers') {
    renderMasterDataUI();
    switchMasterDataTab(defaultTab);
    document.getElementById('masterdata-drawer').classList.remove('hidden');
}

function closeMasterDataDrawer() {
    document.getElementById('masterdata-drawer').classList.add('hidden');
}

function switchMasterDataTab(tabName) {
    document.querySelectorAll('.md-tab-btn').forEach((btn) => {
        const isTarget = btn.dataset.mdTab === tabName;
        btn.className = isTarget
            ? 'md-tab-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 border-brand-600 text-brand-700 transition-soft'
            : 'md-tab-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border-b-2 border-transparent text-slate-500 hover:text-slate-800 transition-soft';
    });
    document.getElementById('md-panel-customers').classList.toggle('hidden', tabName !== 'customers');
    document.getElementById('md-panel-projects').classList.toggle('hidden', tabName !== 'projects');
    document.getElementById('md-panel-company').classList.toggle('hidden', tabName !== 'company');
    document.getElementById('md-panel-billing').classList.toggle('hidden', tabName !== 'billing');
    document.getElementById('md-panel-numbering').classList.toggle('hidden', tabName !== 'numbering');
    document.getElementById('md-panel-backup').classList.toggle('hidden', tabName !== 'backup');
    if (tabName === 'backup') {
        renderBackupStats();
    }
    requestAnimationFrame(() => autoResizeAllFields(document.getElementById('masterdata-drawer')));
}

function resetCustomerForm() {
    document.getElementById('md-cust-id').value = '';
    document.getElementById('md-cust-name').value = '';
    document.getElementById('md-cust-default-proj').value = '';
    const addrEl = document.getElementById('md-cust-address');
    addrEl.value = '';
    autoResizeField(addrEl);
    document.getElementById('md-cust-rate').value = '';
    document.getElementById('md-cust-note').value = '';
    document.getElementById('md-cust-form-title').textContent = 'Neuen Kunden anlegen';
    document.getElementById('md-cust-submit-label').textContent = 'Kunde speichern';
    document.getElementById('btn-md-cust-cancel-edit').classList.add('hidden');
}

function resetProjectForm() {
    document.getElementById('md-proj-id').value = '';
    document.getElementById('md-proj-name').value = '';
    document.getElementById('md-proj-customer').value = '';
    const addrEl = document.getElementById('md-proj-address');
    addrEl.value = '';
    autoResizeField(addrEl);
    document.getElementById('md-proj-form-title').textContent = 'Neues Projekt anlegen';
    document.getElementById('md-proj-submit-label').textContent = 'Projekt speichern';
    document.getElementById('btn-md-proj-cancel-edit').classList.add('hidden');
}

function openHistoryDrawer() {
    renderHistoryList(document.getElementById('history-search').value);
    document.getElementById('history-drawer').classList.remove('hidden');
}

function closeHistoryDrawer() {
    document.getElementById('history-drawer').classList.add('hidden');
}

async function handlePhotoFilesSelected(fileList) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
        showToast('Bitte gültige Bilddateien auswählen.', 'warning');
        return;
    }

    if (!Array.isArray(currentReport.fotos)) currentReport.fotos = [];
    showToast(`${files.length} Foto(s) werden verarbeitet...`, 'info');

    const nowDate = new Date();
    const timestampStr = formatPhotoTimestamp(nowDate);
    let gpsCoords = null;
    if (uiPrefs.photoGps) {
        gpsCoords = await getCurrentPositionOptional(3500);
    }
    const gpsText = gpsCoords ? `${gpsCoords.lat}, ${gpsCoords.lon}` : '';

    let stampText = '';
    if (uiPrefs.photoStamp) {
        stampText = gpsText ? `${timestampStr} | GPS ${gpsText}` : timestampStr;
    }

    let addedCount = 0;
    for (const file of files) {
        try {
            const { dataUrl, width, height } = await compressImageFile(file, 640, 0.55, stampText);
            currentReport.fotos.push({
                id: 'foto-' + Math.random().toString(36).substring(2, 9),
                dataUrl,
                width,
                height,
                caption: '',
                tag: '',
                timestamp: timestampStr,
                gpsText
            });
            addedCount++;
        } catch (e) {
            showToast(`Bild „${file.name}“ konnte nicht gelesen werden.`, 'error');
        }
    }

    if (addedCount > 0) {
        const savedOk = await saveDraft();
        renderPhotos();
        if (savedOk) {
            showToast(`${addedCount} ${addedCount === 1 ? 'Foto' : 'Fotos'} hinzugefügt.`, 'success');
        }
        if (window.Cloud?.pushReportPhotos && currentReport?.id) {
            window.Cloud.pushReportPhotos(currentReport.id, currentReport.fotos).then((synced) => {
                if (Array.isArray(synced) && window.App?.updateLocalPhotoSyncState) {
                    window.App.updateLocalPhotoSyncState(currentReport.id, synced);
                }
            });
        }
    }
}

function openLightbox(photoIdx) {
    const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : [];
    const photo = photos[photoIdx];
    if (!photo) return;
    const modal = document.getElementById('photo-lightbox-modal');
    document.getElementById('lightbox-image').src = photo.dataUrl;
    const tagPrefix = photo.tag ? `[${photo.tag}] ` : '';
    const metaSuffix = [photo.timestamp, photo.gpsText ? `GPS: ${photo.gpsText}` : ''].filter(Boolean).join(' • ');
    const capText = `${tagPrefix}${photo.caption || `Foto ${photoIdx + 1}`}${metaSuffix ? `\n(${metaSuffix})` : ''}`;
    document.getElementById('lightbox-caption').textContent = capText;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    refreshIcons();
}

function closeLightbox() {
    const modal = document.getElementById('photo-lightbox-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.getElementById('lightbox-image').src = '';
}

async function startNextDayReport() {
    const prevCustomer = (currentReport.kunde || '').trim();
    const prevProject = (currentReport.projekt || '').trim();
    const prevAddress = (currentReport.adresse || '').trim();
    const prevDate = currentReport.datum || getTodayISO();

    if (!prevCustomer && !prevProject && !prevAddress) {
        showToast('Kein Kunde oder Projekt im aktuellen Beleg vorhanden.', 'warning');
        return;
    }

    const ok = await showConfirmDialog({
        title: 'Folgetag für selben Auftrag anlegen?',
        message: `Kunde („${prevCustomer || '-'}“), Projekt und Einsatzort werden in einen neuen Beleg übernommen. Zeiten, Positionen und Fotos starten frisch.`,
        confirmText: 'Folgetag anlegen',
        confirmColor: 'brand'
    });
    if (!ok) return;

    let nextDateISO = getTodayISO();
    const parts = prevDate.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0])) {
        const d = new Date(parts[0], parts[1] - 1, parts[2] + 1);
        nextDateISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    signatureEditMode.contractor = false;
    signatureEditMode.customer = false;
    const nextReport = createEmptyReport(true);
    nextReport.kunde = prevCustomer;
    nextReport.projekt = prevProject;
    nextReport.adresse = prevAddress;
    nextReport.datum = nextDateISO;
    nextReport.signatures.contractorPlaceDate = buildDefaultSignaturePlaceDate('contractor', nextReport);
    nextReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', nextReport);
    if (currentReport.billing) {
        nextReport.billing.hourlyRate = currentReport.billing.hourlyRate;
        nextReport.billing.vatRate = currentReport.billing.vatRate;
    }

    currentReport = nextReport;
    activePositionIndex = 0;
    saveDraft();
    renderHeaderFields();
    renderBillingFields();
    renderPositions();
    renderPhotos();
    renderSignatures();
    updateArchiveBadge();
    showToast(`Folgetag (${formatDateGerman(nextDateISO)}, Beleg ${currentReport.id}) vorbereitet.`, 'success');
}

// =========================================================================
// ARCHIV-LISTE: KLICK-HANDLER (Laden, Export, Duplizieren, Löschen)
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    const historyListEl = document.getElementById('history-list');
    if (!historyListEl) return;

    historyListEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-hist-action]');
        if (!btn) return;

        const action = btn.dataset.histAction;
        const id = btn.dataset.id;
        if (!id) return;

        const report = savedReports.find((r) => r.id === id);
        if (!report) return;

        if (action === 'load' || action === 'export') {
            currentReport = normalizeReport(JSON.parse(JSON.stringify(report)));
            activePositionIndex = 0;
            signatureEditMode.contractor = false;
            signatureEditMode.customer = false;
            await saveDraft();

            renderHeaderFields();
            renderBillingFields();
            renderPositions();
            renderPhotos();
            renderSignatures();
            updateArchiveBadge();
            closeHistoryDrawer();

            if ((!currentReport.fotos || currentReport.fotos.length === 0) && Number(currentReport.cloudPhotoCount || 0) > 0) {
                if (window.Cloud?.fetchReportPhotos) {
                    window.Cloud.fetchReportPhotos(currentReport.id).then(async (cloudPhotos) => {
                        if (Array.isArray(cloudPhotos) && cloudPhotos.length > 0 && currentReport.id === id) {
                            currentReport.fotos = cloudPhotos;
                            await saveDraft();
                            renderPhotos();
                        }
                    });
                }
            }

            showToast(`Nachweis ${currentReport.id} geladen.`, 'success');

            if (action === 'export') {
                const exportBtn = document.getElementById('btn-open-export') || document.getElementById('btn-export-modal');
                if (exportBtn) exportBtn.click();
            }
        } else if (action === 'duplicate') {
            const copy = normalizeReport(JSON.parse(JSON.stringify(report)));
            copy.id = generateNextDocumentId(true);
            copy.datum = getTodayISO();
            copy.updatedAt = new Date().toISOString();
            copy.signatures = {
                contractor: '',
                customer: '',
                contractorPlaceDate: buildDefaultSignaturePlaceDate('contractor', copy),
                customerPlaceDate: buildDefaultSignaturePlaceDate('customer', copy)
            };
            currentReport = copy;
            activePositionIndex = 0;
            await saveDraft();
            renderHeaderFields();
            renderBillingFields();
            renderPositions();
            renderPhotos();
            renderSignatures();
            updateArchiveBadge();
            closeHistoryDrawer();
            showToast(`Duplikat (${copy.id}) angelegt.`, 'success');
        } else if (action === 'delete') {
            const ok = await showConfirmDialog({
                title: `Nachweis ${id} löschen?`,
                message: `Der Nachweis für „${report.kunde || 'Unbekannt'}“ (${formatDateGerman(report.datum)}) wird dauerhaft entfernt.`,
                confirmText: 'Löschen'
            });
            if (!ok) return;

            savedReports = savedReports.filter((r) => r.id !== id);
            await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
            if (window.Cloud?.deleteReport) {
                window.Cloud.deleteReport(id);
            }
            updateArchiveBadge();
            renderHistoryList(document.getElementById('history-search')?.value || '');
            showToast(`Nachweis ${id} gelöscht.`, 'info');
        }
    });
});
// =========================================================================
// PROJEKT-LISTE: KLICK-HANDLER (Übernehmen, Bearbeiten, Löschen)
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    const projListEl = document.getElementById('md-project-list');
    if (!projListEl) return;

    projListEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-md-proj-action]');
        if (!btn) return;

        const action = btn.dataset.mdProjAction;
        const id = btn.dataset.id;
        if (!id) return;

        const proj = masterData.projects.find((p) => p.id === id);
        if (!proj) return;

        if (action === 'use') {
            currentReport.projekt = proj.name || '';
            if (proj.customerName) currentReport.kunde = proj.customerName;
            if (proj.address) currentReport.adresse = proj.address;
            if (currentReport.signatures) {
                currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport);
                renderSignatures();
            }
            await saveDraft();
            renderHeaderFields();
            closeMasterDataDrawer();
            showToast(`Projekt „${proj.name}“ übernommen.`, 'success');
        } else if (action === 'edit') {
            document.getElementById('md-proj-id').value = proj.id;
            document.getElementById('md-proj-name').value = proj.name || '';
            document.getElementById('md-proj-customer').value = proj.customerName || '';
            const addrEl = document.getElementById('md-proj-address');
            addrEl.value = proj.address || '';
            autoResizeField(addrEl);
            document.getElementById('md-proj-form-title').textContent = 'Projekt bearbeiten';
            document.getElementById('md-proj-submit-label').textContent = 'Änderungen speichern';
            document.getElementById('btn-md-proj-cancel-edit').classList.remove('hidden');
            addrEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (action === 'delete') {
            const ok = await showConfirmDialog({
                title: 'Projekt löschen?',
                message: `Das Projekt „${proj.name}“ wird dauerhaft aus dem Stamm entfernt.`,
                confirmText: 'Löschen'
            });
            if (!ok) return;

            masterData.projects = masterData.projects.filter((p) => p.id !== id);
            saveMasterData();
            renderMasterDataUI();
            renderDatalists();
            showToast(`Projekt „${proj.name}“ gelöscht.`, 'info');
        }
    });
});


// =========================================================================
// AUFMASS / MENGENBERECHNUNG (A × B × Preis)
// =========================================================================
function parseCalcNum(val) {
    if (val === null || val === undefined || val === '') return 0;
    const n = parseFloat(String(val).replace(',', '.'));
    return isNaN(n) ? 0 : n;
}

function getCalcRowTotal(row) {
    if (!row) return 0;
    const a = parseCalcNum(row.a);
    const b = parseCalcNum(row.b);
    const preis = parseCalcNum(row.preis);
    if (a === 0 && b === 0) return 0;
    const menge = (a !== 0 && b !== 0) ? (a * b) : (a !== 0 ? a : b);
    return roundCurrency(menge * preis);
}

function getCalcTotalSum(report = currentReport) {
    const rows = Array.isArray(report?.calcRows) ? report.calcRows : [];
    return roundCurrency(rows.reduce((sum, r) => sum + getCalcRowTotal(r), 0));
}

function updateCalcTotals() {
    const sum = getCalcTotalSum(currentReport);
    const totalEl = document.getElementById('calc-total-display');
    const badgeEl = document.getElementById('calc-count-badge');
    if (totalEl) totalEl.textContent = formatEuro(sum);
    if (badgeEl) badgeEl.textContent = String((currentReport.calcRows || []).length);
    updateTotals();
}

function renderCalcRows() {
    const tbody = document.getElementById('calc-rows-body');
    if (!tbody) return;
    if (!Array.isArray(currentReport.calcRows)) currentReport.calcRows = [];

    if (currentReport.calcRows.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="py-4 px-2 text-center text-xs text-slate-400">
                    Noch keine Aufmaß-Zeilen vorhanden. Klicke auf „+ Zeile“.
                </td>
            </tr>
        `;
        updateCalcTotals();
        return;
    }

    tbody.innerHTML = currentReport.calcRows.map((row, idx) => {
        const betrag = getCalcRowTotal(row);
        return `
            <tr data-calc-index="${idx}" class="hover:bg-slate-50/70">
                <td class="py-1.5 px-1.5">
                    <input type="text" inputmode="decimal" data-calc-field="a" data-calc-index="${idx}" value="${escapeHtml(row.a)}" placeholder="z. B. 2,5" class="calc-input w-full px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 tabular-nums" />
                </td>
                <td class="py-1.5 px-1.5">
                    <input type="text" inputmode="decimal" data-calc-field="b" data-calc-index="${idx}" value="${escapeHtml(row.b)}" placeholder="z. B. 3,0" class="calc-input w-full px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 tabular-nums" />
                </td>
                <td class="py-1.5 px-1.5">
                    <input type="text" list="list-calc-einheiten" data-calc-field="einheit" data-calc-index="${idx}" value="${escapeHtml(row.einheit || '')}" placeholder="m²" class="calc-input w-full px-2 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500" />
                </td>
                <td class="py-1.5 px-1.5">
                    <input type="text" inputmode="decimal" data-calc-field="preis" data-calc-index="${idx}" value="${escapeHtml(row.preis)}" placeholder="0,00" class="calc-input w-full px-2 py-1.5 text-xs sm:text-sm text-right bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 tabular-nums" />
                </td>
                <td id="calc-row-total-${idx}" class="py-1.5 px-2 text-right font-semibold text-xs sm:text-sm text-slate-900 tabular-nums whitespace-nowrap">
                    ${formatEuro(betrag)}
                </td>
                <td class="py-1.5 px-1.5 text-center no-print">
                    <button type="button" data-calc-delete="${idx}" title="Zeile löschen" class="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    updateCalcTotals();
    refreshIcons();
}

function addCalcRow() {
    if (!Array.isArray(currentReport.calcRows)) currentReport.calcRows = [];
    currentReport.calcRows.push({
        id: 'calc-' + Math.random().toString(36).substring(2, 9),
        a: '',
        b: '',
        einheit: 'm²',
        preis: ''
    });
    saveDraft();
    renderCalcRows();
}

window.parseCalcNum = parseCalcNum;
window.getCalcRowTotal = getCalcRowTotal;
window.getCalcTotalSum = getCalcTotalSum;
window.updateCalcTotals = updateCalcTotals;
window.renderCalcRows = renderCalcRows;
window.addCalcRow = addCalcRow;
