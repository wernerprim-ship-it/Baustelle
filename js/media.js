'use strict';

// =========================================================================
// MEDIEN: FOTO-DOKUMENTATION & DIGITALE TOUCH-UNTERSCHRIFTEN
// =========================================================================
// ========================================================================= 
// FOTO-DOKUMENTATION (KOMPRIMIERUNG, ZEITSTEMPEL, GPS, TAGGING & RENDERING) 
// ========================================================================= 
function getCurrentPositionOptional(timeoutMs = 3500) { 
return new Promise((resolve) => { 
if (!navigator.geolocation) { 
resolve(null); 
return; 
} 
navigator.geolocation.getCurrentPosition( 
(pos) => { 
resolve({ 
lat: pos.coords.latitude.toFixed(5), 
lon: pos.coords.longitude.toFixed(5) 
}); 
}, 
() => resolve(null), 
{ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 } 
); 
}); 
} 

function formatPhotoTimestamp(dateObj = new Date()) { 
const d = String(dateObj.getDate()).padStart(2, '0'); 
const m = String(dateObj.getMonth() + 1).padStart(2, '0'); 
const y = dateObj.getFullYear(); 
const hh = String(dateObj.getHours()).padStart(2, '0'); 
const mm = String(dateObj.getMinutes()).padStart(2, '0'); 
return `${d}.${m}.${y} ${hh}:${mm}`; 
} 

async function compressImageFile(file, maxSize = 640, quality = 0.55, stampText = '') { 
let source = null;
let objectUrl = null;
let rawW = 640;
let rawH = 480;

if (typeof createImageBitmap === 'function') {
try {
const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
source = bitmap;
rawW = bitmap.width || 640;
rawH = bitmap.height || 480;
} catch (e) {
source = null;
}
}

if (!source) {
objectUrl = URL.createObjectURL(file);
source = await new Promise((resolve, reject) => {
const img = new Image();
img.onload = () => resolve(img);
img.onerror = (err) => reject(err);
img.src = objectUrl;
});
rawW = source.naturalWidth || source.width || 640;
rawH = source.naturalHeight || source.height || 480;
}

try {
let width = rawW;
let height = rawH;

if (width >= height && width > maxSize) { 
height = Math.round((height * maxSize) / width); 
width = maxSize; 
} else if (height > width && height > maxSize) { 
width = Math.round((width * maxSize) / height); 
height = maxSize; 
} 

const canvas = document.createElement('canvas'); 
canvas.width = width; 
canvas.height = height; 
const ctx = canvas.getContext('2d'); 
ctx.fillStyle = '#ffffff'; 
ctx.fillRect(0, 0, width, height); 
ctx.drawImage(source, 0, 0, width, height); 

if (stampText) { 
const fontSize = Math.max(12, Math.round(width * 0.022)); 
ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`; 
const padX = Math.round(fontSize * 0.65); 
const padY = Math.round(fontSize * 0.4); 
const textMetrics = ctx.measureText(stampText); 
const boxW = textMetrics.width + padX * 2; 
const boxH = fontSize + padY * 2; 
const margin = Math.max(8, Math.round(width * 0.015)); 
const boxX = width - boxW - margin; 
const boxY = height - boxH - margin; 

ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'; 
ctx.beginPath(); 
if (ctx.roundRect) { 
ctx.roundRect(boxX, boxY, boxW, boxH, 6); 
} else { 
ctx.rect(boxX, boxY, boxW, boxH); 
} 
ctx.fill(); 

ctx.fillStyle = '#f8fafc'; 
ctx.textBaseline = 'middle'; 
ctx.fillText(stampText, boxX + padX, boxY + boxH / 2); 
} 

const compressedDataUrl = canvas.toDataURL('image/jpeg', quality); 
canvas.width = 0; 
canvas.height = 0; 
return { dataUrl: compressedDataUrl, width, height }; 
} finally {
if (source && typeof source.close === 'function') {
try { source.close(); } catch (e) {}
}
if (objectUrl) {
URL.revokeObjectURL(objectUrl);
}
}
} 

function getPhotoTagBadgeHtml(tagValue, extraClasses = '') { 
if (!tagValue) return ''; 
const found = PHOTO_TAGS.find((t) => t.value === tagValue); 
const cls = found ? found.badgeClass : 'bg-slate-100 text-slate-700 border-slate-200'; 
return `<span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${cls} ${extraClasses}">${escapeHtml(tagValue)}</span>`; 
} 

function renderPhotos() { 
const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 
const gridEl = document.getElementById('photos-grid'); 
const emptyEl = document.getElementById('photos-empty-state'); 
const badgeEl = document.getElementById('photo-count-badge'); 
const sectionEl = document.getElementById('section-photos'); 

badgeEl.textContent = `${photos.length} ${photos.length === 1 ? 'Foto' : 'Fotos'}`; 
const navPhotoEl = document.getElementById('nav-photo-count'); 
if (navPhotoEl) navPhotoEl.textContent = String(photos.length); 

const cloudPhotoCount = Number(currentReport.cloudPhotoCount || 0);
if (photos.length === 0) { 
emptyEl.classList.remove('hidden'); 
if (cloudPhotoCount > 0) {
 emptyEl.innerHTML = `
 <p class="text-xs sm:text-sm font-semibold text-blue-800">${cloudPhotoCount} ${cloudPhotoCount === 1 ? 'Foto ist' : 'Fotos sind'} in der Firebase Cloud gespeichert</p>
 <p class="text-xs text-slate-500 mt-1">Die Bilder werden automatisch aus der Cloud nachgeladen, sobald eine Verbindung besteht.</p>
 <button type="button" id="btn-reload-cloud-photos" class="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-soft shadow-sm">
  <i data-lucide="cloud-download" class="w-3.5 h-3.5"></i>
  <span>Fotos jetzt aus Cloud laden</span>
 </button>
 `;
 const reloadBtn = document.getElementById('btn-reload-cloud-photos');
 if (reloadBtn) {
  reloadBtn.addEventListener('click', () => reloadCurrentReportPhotosFromCloud());
 }
 if (typeof refreshIcons === 'function') refreshIcons();
} else {
 emptyEl.innerHTML = `
 <p class="text-xs sm:text-sm font-medium text-slate-600">Keine Fotos angehängt</p>
 <p class="text-xs text-slate-400 mt-1">Dokumentiere Baustellenzustand, verdeckte Leitungen oder das Arbeitsergebnis (wird direkt in Word und Excel eingebettet).</p>
 `;
}
gridEl.classList.add('hidden'); 
gridEl.classList.remove('grid'); 
sectionEl.classList.add('no-print'); 
gridEl.innerHTML = ''; 
return; 
} 

sectionEl.classList.remove('no-print'); 
emptyEl.classList.add('hidden'); 
gridEl.classList.remove('hidden'); 
gridEl.classList.add('grid'); 

gridEl.innerHTML = photos.map((photo, idx) => { 
const activeTag = photo.tag || ''; 
const tagButtonsHtml = PHOTO_TAGS.filter((t) => t.value !== '').map((t) => { 
const isSelected = activeTag === t.value; 
const btnStyle = isSelected 
? `${t.badgeClass} ring-1 ring-slate-400/50 font-bold` 
: 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 font-medium'; 
return `<button type="button" data-photo-tag-idx="${idx}" data-photo-tag-val="${escapeHtml(t.value)}" class="px-2 py-0.5 rounded-md text-[11px] border transition-soft ${btnStyle}">${escapeHtml(t.label)}</button>`; 
}).join(''); 

const metaParts = []; 
if (photo.timestamp) metaParts.push(photo.timestamp); 
if (photo.gpsText) metaParts.push(`GPS: ${photo.gpsText}`); 
const metaLine = metaParts.join(' • '); 

return ` 
<div class="print-photo-card bg-slate-50 rounded-xl border border-slate-200 p-2.5 flex flex-col gap-2"> 
<div class="relative aspect-[4/3] h-48 sm:h-52 w-full overflow-hidden rounded-lg bg-slate-200 border border-slate-200"> 
<img 
src="${photo.dataUrl}" 
data-photo-zoom="${idx}" 
alt="Foto ${idx + 1}" 
title="Zum Vergrößern klicken" 
class="w-full h-full object-cover cursor-zoom-in hover:scale-[1.02] transition-transform duration-200" 
/> 
<button 
type="button" 
data-photo-delete="${idx}" 
title="Foto entfernen" 
class="no-print absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-slate-900/80 text-white hover:bg-rose-600 transition-soft shadow" 
> 
<i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i> 
</button> 
<div class="no-print absolute top-2 left-2 flex flex-wrap items-center gap-1"> 
<span class="px-2 py-0.5 rounded bg-slate-900/75 text-white text-[11px] font-semibold"> 
Foto ${idx + 1} 
</span> 
${photo.cloudSynced
 ? '<span title="In Firebase Cloud gesichert" class="px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-semibold shadow-sm">☁️ Cloud</span>'
 : '<span title="Nur lokal gespeichert – wird bei Verbindung synchronisiert" class="px-1.5 py-0.5 rounded bg-amber-500/90 text-white text-[10px] font-semibold shadow-sm">⏳ Lokal</span>'}
${getPhotoTagBadgeHtml(activeTag, 'shadow-sm')} 
</div> 
</div> 

<!-- Schnell-Tagging (Vorher / Nachher / Mangel / Material) --> 
<div class="no-print flex flex-wrap items-center gap-1"> 
${tagButtonsHtml} 
</div> 

<textarea 
rows="1" 
data-photo-caption="${idx}" 
placeholder="Bildbeschreibung (optional)..." 
class="auto-grow no-print w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500" 
>${escapeHtml(photo.caption || '')}</textarea> 

${metaLine ? `<div class="no-print text-[11px] text-slate-400 flex items-center gap-1 px-0.5"><i data-lucide="clock" class="w-3 h-3 shrink-0"></i><span class="truncate">${escapeHtml(metaLine)}</span></div>` : ''} 

<div class="hidden print-photo-caption"> 
<div class="flex items-center justify-between gap-2"> 
<strong>Foto ${idx + 1}${activeTag ? ` [${escapeHtml(activeTag.toUpperCase())}]` : ''}:</strong> 
${metaLine ? `<span class="text-[7.5pt] text-slate-500">${escapeHtml(metaLine)}</span>` : ''} 
</div> 
<div id="print-caption-text-${idx}" class="print-mirror-text">${escapeHtml(photo.caption || 'Ohne Beschreibung')}</div> 
</div> 
</div> 
`; 
}).join(''); 

refreshIcons(); 
requestAnimationFrame(() => autoResizeAllFields(gridEl)); 
} 

let isLoadingCloudPhotos = false;

async function reloadCurrentReportPhotosFromCloud(silent = false) {
 const targetReportId = currentReport?.id;
 if (!targetReportId || !window.StundenzettelCloud?.fetchReportPhotos || isLoadingCloudPhotos) return;

 isLoadingCloudPhotos = true;
 if (!silent) showToast('Lade Fotos aus der Cloud...', 'info');
 try {
  const cloudPhotos = await window.StundenzettelCloud.fetchReportPhotos(targetReportId);
  if (Array.isArray(cloudPhotos) && cloudPhotos.length > 0) {
   const idx = savedReports.findIndex((r) => r.id === targetReportId);
   if (idx >= 0) {
    savedReports[idx].fotos = cloudPhotos;
    savedReports[idx].cloudPhotoCount = cloudPhotos.length;
    await idbStore.set(STORAGE_KEY_REPORTS, savedReports);
   }
   if (currentReport?.id === targetReportId) {
    currentReport.fotos = cloudPhotos;
    currentReport.cloudPhotoCount = cloudPhotos.length;
    await saveDraft();
    renderPhotos();
   }
   await updateStorageQuotaUI();
   if (!silent) showToast(`${cloudPhotos.length} Foto(s) aus der Cloud geladen.`, 'success');
  } else if (!silent) {
   showToast('Keine Cloud-Fotos für diesen Beleg gefunden.', 'warning');
  }
 } catch (e) {
  if (!silent) showToast('Cloud-Fotos konnten nicht geladen werden.', 'error');
 } finally {
  isLoadingCloudPhotos = false;
 }
}

function dataUrlToBlob(dataUrl) { 
const parts = dataUrl.split(','); 
const mimeMatch = parts[0].match(/:(.*?);/); 
const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'; 
const binary = atob(parts[1]); 
const len = binary.length; 
const bytes = new Uint8Array(len); 
for (let i = 0; i < len; i++) { 
bytes[i] = binary.charCodeAt(i); 
} 
return new Blob([bytes], { type: mime }); 
} 

function dataUrlToUint8Array(dataUrl) { 
const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl; 
const binary = atob(base64); 
const len = binary.length; 
const bytes = new Uint8Array(len); 
for (let i = 0; i < len; i++) { 
bytes[i] = binary.charCodeAt(i); 
} 
return bytes; 
} 

function getImageDimensionsFromDataUrl(dataUrl) { 
return new Promise((resolve) => { 
const img = new Image(); 
img.onload = () => resolve({ width: img.width || 200, height: img.height || 80 }); 
img.onerror = () => resolve({ width: 200, height: 80 }); 
img.src = dataUrl; 
}); 
} 

function downloadAllPhotos() { 
const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 
if (photos.length === 0) { 
showToast('Keine Fotos zum Herunterladen vorhanden.', 'info'); 
return; 
} 
photos.forEach((photo, idx) => { 
setTimeout(() => {
const blob = dataUrlToBlob(photo.dataUrl); 
const url = URL.createObjectURL(blob); 
const a = document.createElement('a'); 
a.href = url; 
a.download = `${currentReport.id || 'Beleg'}_Foto_${idx + 1}.jpg`; 
document.body.appendChild(a); 
a.click(); 
document.body.removeChild(a); 
setTimeout(() => URL.revokeObjectURL(url), 1000); 
}, idx * 150);
}); 
showToast(`${photos.length} Foto(s) als JPEG heruntergeladen.`, 'success'); 
} 


// ========================================================================= 
// DIGITALE TOUCH-UNTERSCHRIFTEN (CANVAS ENGINE) 
// ========================================================================= 
const signaturePads = {}; 
const signatureEditMode = { 
contractor: false, 
customer: false 
}; 

function updateSignatureStatusBadges() {
const signedCount = (currentReport.signatures?.contractor ? 1 : 0) + (currentReport.signatures?.customer ? 1 : 0); 
const sigStatusEl = document.getElementById('signatures-status-badge'); 
const navSigEl = document.getElementById('nav-sig-badge'); 
if (sigStatusEl) { 
sigStatusEl.textContent = `${signedCount}/2 unterschrieben`; 
sigStatusEl.className = signedCount === 2 
? 'px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 shrink-0 no-print' 
: signedCount === 1 
? 'px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 shrink-0 no-print' 
: 'px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 shrink-0 no-print'; 
} 
if (navSigEl) { 
navSigEl.textContent = `${signedCount}/2`; 
navSigEl.className = signedCount === 2 
? 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800' 
: 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600'; 
} 
}

function setSignatureEditMode(role, enabled) { 
signatureEditMode[role] = Boolean(enabled); 
const isEnabled = signatureEditMode[role]; 

const btn = document.getElementById(`btn-toggle-sig-${role}`); 
const box = document.getElementById(`sig-box-${role}`); 
const canvas = document.getElementById(`sig-canvas-${role}`); 
const placeholder = document.getElementById(`sig-placeholder-${role}`); 
const clearBtn = document.getElementById(`btn-clear-sig-${role}`); 
const placeInput = document.getElementById(`input-sig-place-${role}`); 

if (btn) { 
btn.className = isEnabled 
? 'no-print inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold border transition-soft shrink-0 bg-brand-600 text-white border-brand-700 hover:bg-brand-700 shadow-sm' 
: 'no-print inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold border transition-soft shrink-0 bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'; 
btn.innerHTML = isEnabled 
? '<i data-lucide="pen-tool" class="w-3 h-3"></i><span>Bearbeiten: Ein</span>' 
: '<i data-lucide="lock" class="w-3 h-3"></i><span>Bearbeiten: Aus</span>'; 
} 

if (box) { 
box.className = isEnabled 
? 'sig-pad-box relative h-36 sm:h-24 w-full rounded-xl bg-white border-2 border-dashed border-brand-400 ring-2 ring-brand-500/15 overflow-hidden transition-soft' 
: 'sig-pad-box relative h-36 sm:h-24 w-full rounded-xl bg-slate-100/80 border border-solid border-slate-200 overflow-hidden transition-soft'; 
} 

if (canvas) { 
canvas.classList.toggle('sig-locked', !isEnabled); 
} 

if (placeholder) { 
const defaultLabel = role === 'contractor' 
? 'Hier unterschreiben (Auftragnehmer)' 
: 'Hier unterschreiben (Kunde / Auftraggeber)'; 
placeholder.textContent = isEnabled ? defaultLabel : 'Zum Unterschreiben „Bearbeiten“ einschalten'; 
} 

if (clearBtn) { 
clearBtn.classList.toggle('hidden', !isEnabled); 
} 

if (placeInput) { 
placeInput.disabled = !isEnabled; 
} 

if (signaturePads[role]) { 
requestAnimationFrame(() => signaturePads[role].renderFromReport()); 
} 

refreshIcons(); 
} 

function initSignaturePad(role, canvasId, placeholderId) { 
const canvas = document.getElementById(canvasId); 
const placeholder = document.getElementById(placeholderId); 
if (!canvas) return; 

const ctx = canvas.getContext('2d'); 
let isDrawing = false; 
let lastX = 0; 
let lastY = 0; 
let hasDrawnStrokes = false;

let lastRenderedWidth = 0; 

const syncPrintSigImage = (dataUrl) => {
const boxEl = document.getElementById(`sig-box-${role}`);
const imgEl = document.getElementById(`print-sig-img-${role}`);
if (!boxEl || !imgEl) return;
if (dataUrl && dataUrl.includes(',')) {
 imgEl.src = dataUrl;
 boxEl.classList.add('has-print-img');
} else {
 imgEl.removeAttribute('src');
 boxEl.classList.remove('has-print-img');
}
};

const resizeCanvas = (preserveDataUrl = null, forceRedraw = false) => { 
const rect = canvas.getBoundingClientRect(); 
if (rect.width === 0 || rect.height === 0) return; 
const currentWidth = Math.round(rect.width); 
if (!forceRedraw && lastRenderedWidth === currentWidth && preserveDataUrl === null) { 
return; 
} 
lastRenderedWidth = currentWidth; 

// Aktuellen Canvas-Inhalt vor dem Löschen durch Größenänderung/Drehung zuverlässig retten
let existingBackup = '';
if (preserveDataUrl === null) {
 if (hasDrawnStrokes && canvas.width > 0 && canvas.height > 0) {
  try { existingBackup = canvas.toDataURL('image/png'); } catch (e) {}
 }
 if (!existingBackup) {
  existingBackup = currentReport?.signatures?.[role] || '';
 }
 if (!existingBackup && canvas.width > 0 && canvas.height > 0) {
  try { existingBackup = canvas.toDataURL('image/png'); } catch (e) {}
 }
}

const dpr = Math.max(window.devicePixelRatio || 1, 2); 
canvas.width = Math.round(rect.width * dpr); 
canvas.height = Math.round(rect.height * dpr); 
ctx.setTransform(1, 0, 0, 1, 0, 0); 
ctx.scale(dpr, dpr); 
ctx.lineCap = 'round'; 
ctx.lineJoin = 'round'; 
ctx.lineWidth = 2.1; 
ctx.strokeStyle = '#0f172a'; 

const dataToDraw = preserveDataUrl !== null ? preserveDataUrl : existingBackup; 
syncPrintSigImage(dataToDraw);

if (dataToDraw) { 
const img = new Image(); 
img.onload = () => { 
ctx.clearRect(0, 0, rect.width, rect.height); 
const scale = Math.min(rect.width / (img.width || rect.width), rect.height / (img.height || rect.height));
const drawW = (img.width || rect.width) * scale;
const drawH = (img.height || rect.height) * scale;
const offsetX = (rect.width - drawW) / 2;
const offsetY = (rect.height - drawH) / 2;
ctx.drawImage(img, offsetX, offsetY, drawW, drawH); 
}; 
img.src = dataToDraw; 
if (placeholder) placeholder.classList.add('hidden'); 
} else { 
ctx.clearRect(0, 0, rect.width, rect.height); 
if (placeholder) placeholder.classList.remove('hidden'); 
} 
}; 

const getCoords = (e) => { 
const rect = canvas.getBoundingClientRect(); 
return { 
x: e.clientX - rect.left, 
y: e.clientY - rect.top 
}; 
}; 

canvas.addEventListener('pointerdown', (e) => { 
if (!signatureEditMode[role]) return; 
if (e.button !== 0 && e.pointerType === 'mouse') return; 
e.preventDefault(); 
canvas.setPointerCapture(e.pointerId); 
isDrawing = true; 
hasDrawnStrokes = true;
const { x, y } = getCoords(e); 
lastX = x; 
lastY = y; 
if (placeholder) placeholder.classList.add('hidden'); 
ctx.beginPath(); 
ctx.moveTo(lastX, lastY); 
ctx.lineTo(lastX + 0.1, lastY + 0.1); 
ctx.stroke(); 
}); 

canvas.addEventListener('pointermove', (e) => { 
if (!isDrawing) return; 
e.preventDefault(); 
const { x, y } = getCoords(e); 
ctx.beginPath(); 
ctx.moveTo(lastX, lastY); 
ctx.lineTo(x, y); 
ctx.stroke(); 
lastX = x; 
lastY = y; 
}); 

const finishStroke = () => { 
if (!isDrawing) return; 
isDrawing = false; 
if (!currentReport.signatures) currentReport.signatures = { contractor: '', customer: '' }; 
const sigUrl = canvas.toDataURL('image/png');
currentReport.signatures[role] = sigUrl; 
syncPrintSigImage(sigUrl);
updateSignatureStatusBadges();
if (typeof updateArchiveBadge === 'function') updateArchiveBadge();
saveDraft(); 
}; 

canvas.addEventListener('pointerup', finishStroke); 
canvas.addEventListener('pointercancel', finishStroke); 

signaturePads[role] = { 
clear: () => { 
const rect = canvas.getBoundingClientRect(); 
ctx.clearRect(0, 0, rect.width || canvas.width, rect.height || canvas.height); 
if (!currentReport.signatures) currentReport.signatures = { contractor: '', customer: '' }; 
hasDrawnStrokes = false;
currentReport.signatures[role] = ''; 
syncPrintSigImage('');
if (placeholder) placeholder.classList.remove('hidden'); 
updateSignatureStatusBadges();
if (typeof updateArchiveBadge === 'function') updateArchiveBadge();
saveDraft(); 
}, 
renderFromReport: () => { 
hasDrawnStrokes = Boolean(currentReport?.signatures?.[role]);
resizeCanvas(currentReport?.signatures?.[role] || '', true); 
}, 
handleViewportResize: () => { 
resizeCanvas(null, false); 
} 
}; 

resizeCanvas(null, true); 
} 

function renderSignatures() { 
if (!currentReport.signatures) { 
currentReport.signatures = { 
contractor: '', 
customer: '', 
contractorPlaceDate: buildDefaultSignaturePlaceDate('contractor', currentReport), 
customerPlaceDate: buildDefaultSignaturePlaceDate('customer', currentReport) 
}; 
} 
if (currentReport.signatures.contractorPlaceDate === undefined) { 
currentReport.signatures.contractorPlaceDate = buildDefaultSignaturePlaceDate('contractor', currentReport); 
} 
if (currentReport.signatures.customerPlaceDate === undefined) { 
currentReport.signatures.customerPlaceDate = buildDefaultSignaturePlaceDate('customer', currentReport); 
} 

const inpContr = document.getElementById('input-sig-place-contractor'); 
const inpCust = document.getElementById('input-sig-place-customer'); 
const prtContr = document.getElementById('print-sig-place-contractor'); 
const prtCust = document.getElementById('print-sig-place-customer'); 

if (inpContr && document.activeElement !== inpContr) { 
inpContr.value = currentReport.signatures.contractorPlaceDate || ''; 
} 
if (inpCust && document.activeElement !== inpCust) { 
inpCust.value = currentReport.signatures.customerPlaceDate || ''; 
} 
if (prtContr) prtContr.textContent = currentReport.signatures.contractorPlaceDate || ''; 
if (prtCust) prtCust.textContent = currentReport.signatures.customerPlaceDate || ''; 

if (signaturePads.contractor) signaturePads.contractor.renderFromReport(); 
if (signaturePads.customer) signaturePads.customer.renderFromReport(); 
setSignatureEditMode('contractor', signatureEditMode.contractor); 
setSignatureEditMode('customer', signatureEditMode.customer); 
updateSignatureStatusBadges();
} 
