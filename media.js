/* ==========================================================================
   DATEI: js/media.js
   Touch-Unterschriften (Canvas) & Foto-Dokumentation (inkl. Komprimierung,
   optionalem Zeitstempel, GPS-Koordinaten, Lightbox & DIN-A4-Drucksteuerung)
   ========================================================================== */

let currentPhotos = [];

const signaturePads = {
  contractor: {
    canvas: null,
    ctx: null,
    drawing: false,
    hasInk: false,
    unlocked: false,
    lastDataUrl: '',
    lastX: 0,
    lastY: 0
  },
  customer: {
    canvas: null,
    ctx: null,
    drawing: false,
    hasInk: false,
    unlocked: false,
    lastDataUrl: '',
    lastX: 0,
    lastY: 0
  }
};

/* ==========================================================================
   1. DIGITALE TOUCH-UNTERSCHRIFTEN (CANVAS)
   ========================================================================== */
function updateSignatureStatusBadge() {
  const count = (signaturePads.contractor.hasInk ? 1 : 0) + (signaturePads.customer.hasInk ? 1 : 0);
  const badge = document.getElementById('signatures-status-badge');
  const navBadge = document.getElementById('nav-sig-badge');

  const label = `${count}/2 unterschrieben`;
  if (badge) {
    badge.textContent = label;
    badge.className = count === 2
      ? 'px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 no-print'
      : count === 1
        ? 'px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0 no-print'
        : 'px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 shrink-0 no-print';
  }
  if (navBadge) {
    navBadge.textContent = `${count}/2`;
    navBadge.className = count === 2
      ? 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700'
      : 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600';
  }
}

function syncSignaturePrintMirrors(role) {
  const pad = signaturePads[role];
  const imgEl = document.getElementById(`print-sig-img-${role}`);
  const placeInput = document.getElementById(`input-sig-place-${role}`);
  const placePrint = document.getElementById(`print-sig-place-${role}`);

  if (placePrint && placeInput) {
    placePrint.textContent = placeInput.value.trim();
  }

  if (imgEl && pad) {
    if (pad.hasInk && pad.lastDataUrl) {
      imgEl.src = pad.lastDataUrl;
      imgEl.classList.remove('hidden');
    } else {
      imgEl.removeAttribute('src');
      imgEl.classList.add('hidden');
    }
  }
}

function setSignatureEditMode(role, unlocked) {
  const pad = signaturePads[role];
  if (!pad) return;
  pad.unlocked = Boolean(unlocked);

  const canvas = document.getElementById(`sig-canvas-${role}`);
  const box = document.getElementById(`sig-box-${role}`);
  const toggleBtn = document.getElementById(`btn-toggle-sig-${role}`);
  const clearBtn = document.getElementById(`btn-clear-sig-${role}`);
  const placeholder = document.getElementById(`sig-placeholder-${role}`);
  const placeInput = document.getElementById(`input-sig-place-${role}`);

  if (canvas) {
    canvas.classList.toggle('sig-locked', !pad.unlocked);
  }
  if (placeInput) {
    placeInput.disabled = !pad.unlocked;
  }
  if (box) {
    box.className = pad.unlocked
      ? 'sig-pad-box relative h-36 sm:h-24 w-full rounded-xl bg-white border-2 border-dashed border-brand-400 ring-2 ring-brand-500/15 overflow-hidden transition-soft'
      : 'sig-pad-box relative h-36 sm:h-24 w-full rounded-xl bg-slate-100/80 border border-solid border-slate-200 overflow-hidden transition-soft';
  }
  if (toggleBtn) {
    toggleBtn.className = pad.unlocked
      ? 'no-print inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold border transition-soft shrink-0 bg-brand-600 text-white border-brand-600 shadow-2xs'
      : 'no-print inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-semibold border transition-soft shrink-0 bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200';
    toggleBtn.innerHTML = pad.unlocked
      ? '<i data-lucide="unlock" class="w-3 h-3"></i><span>Bearbeiten: Ein</span>'
      : '<i data-lucide="lock" class="w-3 h-3"></i><span>Bearbeiten: Aus</span>';
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !pad.unlocked || !pad.hasInk);
  }
  if (placeholder) {
    placeholder.classList.toggle('hidden', pad.hasInk);
    placeholder.textContent = pad.unlocked
      ? 'Hier mit Finger, Stift oder Maus unterschreiben'
      : 'Zum Unterschreiben „Bearbeiten“ einschalten';
  }

  if (window.lucide) lucide.createIcons();
}

function resizeSignatureCanvas(role) {
  const pad = signaturePads[role];
  if (!pad || !pad.canvas) return;
  const rect = pad.canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  const existingDataUrl = pad.hasInk ? pad.lastDataUrl : '';

  pad.canvas.width = Math.round(rect.width * dpr);
  pad.canvas.height = Math.round(rect.height * dpr);

  const ctx = pad.canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  pad.ctx = ctx;

  if (existingDataUrl) {
    loadSignatureFromDataUrl(role, existingDataUrl);
  }
}

function loadSignatureFromDataUrl(role, dataUrl) {
  const pad = signaturePads[role];
  if (!pad || !pad.canvas) return;

  const rect = pad.canvas.getBoundingClientRect();
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  if (rect.width > 0 && rect.height > 0 && (pad.canvas.width === 0 || pad.canvas.height === 0)) {
    pad.canvas.width = Math.round(rect.width * dpr);
    pad.canvas.height = Math.round(rect.height * dpr);
  }

  const ctx = pad.canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  pad.ctx = ctx;

  if (!dataUrl) {
    pad.hasInk = false;
    pad.lastDataUrl = '';
    setSignatureEditMode(role, pad.unlocked);
    updateSignatureStatusBadge();
    syncSignaturePrintMirrors(role);
    return;
  }

  pad.hasInk = true;
  pad.lastDataUrl = dataUrl;
  setSignatureEditMode(role, pad.unlocked);
  updateSignatureStatusBadge();
  syncSignaturePrintMirrors(role);

  const img = new Image();
  img.onload = () => {
    const drawW = rect.width || (pad.canvas.width / dpr);
    const drawH = rect.height || (pad.canvas.height / dpr);
    if (drawW > 0 && drawH > 0) {
      ctx.clearRect(0, 0, drawW, drawH);
      ctx.drawImage(img, 0, 0, drawW, drawH);
    }
  };
  img.src = dataUrl;
}

function clearSignaturePad(role) {
  const pad = signaturePads[role];
  if (!pad || !pad.canvas) return;
  const ctx = pad.canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
  ctx.restore();

  pad.hasInk = false;
  pad.lastDataUrl = '';
  setSignatureEditMode(role, pad.unlocked);
  updateSignatureStatusBadge();
  syncSignaturePrintMirrors(role);
  if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
}

function getSignatureDataUrl(role) {
  const pad = signaturePads[role];
  if (!pad || !pad.hasInk) return '';
  return pad.lastDataUrl || '';
}

function initSignaturePads() {
  ['contractor', 'customer'].forEach((role) => {
    const canvas = document.getElementById(`sig-canvas-${role}`);
    if (!canvas) return;

    const pad = signaturePads[role];
    pad.canvas = canvas;
    resizeSignatureCanvas(role);

    const getCoords = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!pad.unlocked) return;
      if (canvas.width === 0 || canvas.height === 0) resizeSignatureCanvas(role);
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const { x, y } = getCoords(e);
      pad.drawing = true;
      pad.lastX = x;
      pad.lastY = y;

      pad.ctx.beginPath();
      pad.ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      pad.ctx.fillStyle = '#0f172a';
      pad.ctx.fill();

      pad.hasInk = true;
      document.getElementById(`sig-placeholder-${role}`)?.classList.add('hidden');
      document.getElementById(`btn-clear-sig-${role}`)?.classList.remove('hidden');
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!pad.drawing || !pad.unlocked) return;
      e.preventDefault();
      const { x, y } = getCoords(e);
      pad.ctx.beginPath();
      pad.ctx.moveTo(pad.lastX, pad.lastY);
      pad.ctx.lineTo(x, y);
      pad.ctx.stroke();
      pad.lastX = x;
      pad.lastY = y;
    });

    const finishStroke = () => {
      if (!pad.drawing) return;
      pad.drawing = false;
      try {
        pad.lastDataUrl = canvas.toDataURL('image/png');
      } catch (err) {
        console.warn('Unterschrift konnte nicht serialisiert werden:', err);
      }
      updateSignatureStatusBadge();
      syncSignaturePrintMirrors(role);
      if (typeof updateSaveStatusBadge === 'function') updateSaveStatusBadge('Ungespeichert', false);
      if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    };

    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    document.getElementById(`btn-toggle-sig-${role}`)?.addEventListener('click', () => {
      setSignatureEditMode(role, !pad.unlocked);
    });

    document.getElementById(`btn-clear-sig-${role}`)?.addEventListener('click', () => {
      clearSignaturePad(role);
    });

    document.getElementById(`input-sig-place-${role}`)?.addEventListener('input', () => {
      syncSignaturePrintMirrors(role);
      if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    });
  });

  window.addEventListener('resize', () => {
    resizeSignatureCanvas('contractor');
    resizeSignatureCanvas('customer');
  });
}

/* ==========================================================================
   2. FOTO-DOKUMENTATION (KOMPRIMIERUNG, ZEITSTEMPEL, GPS & LIGHTBOX)
   ========================================================================== */
function getCurrentPhotos() {
  return currentPhotos.map((p) => ({ ...p }));
}

function getCurrentPositionOptional(timeoutMs = 3500) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: pos.coords.latitude.toFixed(5),
        lon: pos.coords.longitude.toFixed(5)
      }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}

function compressImageFile(file, options = {}) {
  const { maxDim = 1400, quality = 0.82, addStamp = false, gpsText = '' } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Bild konnte nicht dekodiert werden.'));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;

        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        if (addStamp) {
          const now = new Date();
          const dateStr = now.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
          const timeStr = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
          const stampLine = gpsText ? `${dateStr} ${timeStr} Uhr • GPS ${gpsText}` : `${dateStr} ${timeStr} Uhr`;

          const fontSize = Math.max(13, Math.round(w * 0.019));
          ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
          const textMetrics = ctx.measureText(stampLine);
          const padX = Math.round(fontSize * 0.7);
          const padY = Math.round(fontSize * 0.45);
          const boxW = textMetrics.width + padX * 2;
          const boxH = fontSize + padY * 2;
          const margin = Math.round(fontSize * 0.8);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(w - boxW - margin, h - boxH - margin, boxW, boxH);

          ctx.fillStyle = '#f8fafc';
          ctx.textBaseline = 'middle';
          ctx.fillText(stampLine, w - boxW - margin + padX, h - margin - boxH / 2);
        }

        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function handlePhotoFilesSelected(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (files.length === 0) return;

  const addStamp = Boolean(document.getElementById('toggle-photo-stamp')?.checked);
  const useGps = Boolean(document.getElementById('toggle-photo-gps')?.checked);

  let gpsText = '';
  if (addStamp && useGps) {
    const coords = await getCurrentPositionOptional();
    if (coords) gpsText = `${coords.lat}, ${coords.lon}`;
  }

  let added = 0;
  for (const file of files) {
    try {
      const dataUrl = await compressImageFile(file, { addStamp, gpsText });
      currentPhotos.push({
        id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dataUrl,
        caption: '',
        createdAt: new Date().toISOString()
      });
      added++;
    } catch (err) {
      console.error('Fehler beim Verarbeiten eines Fotos:', err);
      showToast(`Foto "${file.name}" konnte nicht verarbeitet werden.`, 'error');
    }
  }

  if (added > 0) {
    // Foto-Sektion automatisch aufklappen, falls eingeklappt
    const body = document.getElementById('photos-collapsible-body');
    const icon = document.getElementById('photos-chevron-icon');
    if (body && body.classList.contains('hidden')) {
      body.classList.remove('hidden');
      if (icon) icon.setAttribute('data-lucide', 'chevron-up');
      const states = getSectionStates();
      states.photos = false;
      setSectionStates(states);
    }

    renderPhotosGrid();
    if (typeof updateSaveStatusBadge === 'function') updateSaveStatusBadge('Ungespeichert', false);
    if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    showToast(`${added} Foto(s) hinzugefügt.`, 'success');
  }
}

function openPhotoLightbox(photo) {
  const modal = document.getElementById('photo-lightbox-modal');
  const img = document.getElementById('lightbox-image');
  const cap = document.getElementById('lightbox-caption');
  if (!modal || !img) return;

  img.src = photo.dataUrl;
  if (cap) cap.textContent = photo.caption || 'Baustellen-Dokumentation';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (window.lucide) lucide.createIcons();
}

function renderPhotosGrid() {
  const section = document.getElementById('section-photos');
  const emptyState = document.getElementById('photos-empty-state');
  const grid = document.getElementById('photos-grid');
  const badge = document.getElementById('photo-count-badge');
  const navBadge = document.getElementById('nav-photo-count');

  const validPhotos = (currentPhotos || []).filter((p) => p && p.dataUrl);

  if (section) {
    section.classList.toggle('has-photos', validPhotos.length > 0);
  }

  const countText = `${validPhotos.length} Foto${validPhotos.length === 1 ? '' : 's'}`;
  if (badge) {
    badge.textContent = countText;
    badge.className = validPhotos.length > 0
      ? 'px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200 shrink-0 no-print'
      : 'px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 shrink-0 no-print';
  }
  if (navBadge) {
    navBadge.textContent = String(validPhotos.length);
    navBadge.className = validPhotos.length > 0
      ? 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-brand-50 text-brand-700'
      : 'px-1.5 py-0.2 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600';
  }

  if (!grid || !emptyState) return;

  if (validPhotos.length === 0) {
    emptyState.classList.remove('hidden');
    grid.classList.add('hidden');
    grid.classList.remove('grid');
    grid.innerHTML = '';
    return;
  }

  emptyState.classList.add('hidden');
  grid.classList.remove('hidden');
  grid.classList.add('grid');

  grid.innerHTML = validPhotos.map((photo, index) => `
    <div class="print-photo-card bg-slate-50 rounded-xl border border-slate-200 overflow-hidden flex flex-col shadow-2xs" data-photo-id="${escapeHtml(photo.id)}">
      <div class="relative group bg-slate-900/5 aspect-[4/3] overflow-hidden">
        <img src="${photo.dataUrl}" alt="Foto ${index + 1}" class="w-full h-full object-cover cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.02]" data-photo-zoom="${escapeHtml(photo.id)}" />
        <span class="no-print absolute top-2 left-2 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900/75 text-white">
          Foto ${index + 1}
        </span>
        <button type="button" data-photo-delete="${escapeHtml(photo.id)}" title="Foto entfernen" class="no-print absolute top-2 right-2 p-1.5 rounded-lg bg-white/95 text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 shadow-sm transition-soft">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
      <div class="p-2.5 bg-white border-t border-slate-100 flex-1 flex flex-col">
        <textarea rows="1" data-photo-caption="${escapeHtml(photo.id)}" placeholder="Bildbeschreibung / Notiz (optional)..." class="auto-grow no-print w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500">${escapeHtml(photo.caption || '')}</textarea>
        <div class="hidden print-only text-[11px] text-slate-800 leading-snug">
          <strong>Foto ${index + 1}:</strong> ${escapeHtml(photo.caption || 'Dokumentation')}
        </div>
      </div>
    </div>
  `).join('');

  grid.querySelectorAll('textarea[data-photo-caption]').forEach((ta) => {
    if (typeof autoResizeTextarea === 'function') autoResizeTextarea(ta);
    ta.addEventListener('input', () => {
      if (typeof autoResizeTextarea === 'function') autoResizeTextarea(ta);
      const target = currentPhotos.find((p) => p.id === ta.dataset.photoCaption);
      if (target) {
        target.caption = ta.value;
        const printMirror = ta.parentElement?.querySelector('.print-only');
        const idx = currentPhotos.indexOf(target);
        if (printMirror) {
          printMirror.innerHTML = `<strong>Foto ${idx + 1}:</strong> ${escapeHtml(target.caption || 'Dokumentation')}`;
        }
      }
      if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    });
  });

  grid.querySelectorAll('[data-photo-zoom]').forEach((imgEl) => {
    imgEl.addEventListener('click', () => {
      const target = currentPhotos.find((p) => p.id === imgEl.dataset.photoZoom);
      if (target) openPhotoLightbox(target);
    });
  });

  grid.querySelectorAll('[data-photo-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPhotos = currentPhotos.filter((p) => p.id !== btn.dataset.photoDelete);
      renderPhotosGrid();
      if (typeof updateSaveStatusBadge === 'function') updateSaveStatusBadge('Ungespeichert', false);
      if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
      showToast('Foto entfernt.', 'info');
    });
  });

  if (window.lucide) lucide.createIcons();
}

function initPhotoHandlers() {
  const cameraInput = document.getElementById('input-photo-camera');
  const uploadInput = document.getElementById('input-photo-upload');
  const stampToggle = document.getElementById('toggle-photo-stamp');
  const gpsToggle = document.getElementById('toggle-photo-gps');

  if (stampToggle) {
    stampToggle.checked = getPhotoStampEnabled();
    stampToggle.addEventListener('change', () => setPhotoStampEnabled(stampToggle.checked));
  }
  if (gpsToggle) {
    gpsToggle.checked = getPhotoGpsEnabled();
    gpsToggle.addEventListener('change', () => setPhotoGpsEnabled(gpsToggle.checked));
  }

  document.getElementById('btn-take-photo')?.addEventListener('click', () => cameraInput?.click());
  document.getElementById('btn-take-photo-quick')?.addEventListener('click', (e) => {
    e.stopPropagation();
    cameraInput?.click();
  });
  document.getElementById('btn-add-photo')?.addEventListener('click', () => uploadInput?.click());

  cameraInput?.addEventListener('change', async (e) => {
    await handlePhotoFilesSelected(e.target.files);
    e.target.value = '';
  });

  uploadInput?.addEventListener('change', async (e) => {
    await handlePhotoFilesSelected(e.target.files);
    e.target.value = '';
  });

  const lightbox = document.getElementById('photo-lightbox-modal');
  document.getElementById('close-lightbox-btn')?.addEventListener('click', () => {
    lightbox?.classList.add('hidden');
    lightbox?.classList.remove('flex');
  });
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) {
      lightbox.classList.add('hidden');
      lightbox.classList.remove('flex');
    }
  });
}