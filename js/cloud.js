/* ==========================================================================
   DATEI: js/cloud.js
   Firebase Cloud Firestore Echtzeit-Synchronisation (inkl. Foto-Subcollection)
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCLnW0L13f1hLddC_hZ4Y3n9q1t9_182904",
  authDomain: "schreinerei-felten.firebaseapp.com",
  projectId: "schreinerei-felten",
  storageBucket: "schreinerei-felten.firebasestorage.app",
  messagingSenderId: "397574157305",
  appId: "1:397574157305:web:4417f73a326f377e3934a1"
};

const app = initializeApp(firebaseConfig);
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch {
  db = getFirestore(app);
}
const auth = getAuth(app);

const COL_REPORTS = "leistungsnachweise";
const COL_META = "einstellungen";
const SUBCOL_FOTOS = "fotos";

let isCloudReady = false;
let isApplyingCloudReports = false;
let isApplyingCloudMasterData = false;
let unsubReports = null;
let unsubMeta = null;

function setCloudSyncStatus(state, label) {
  const badge = document.getElementById("cloud-sync-badge");
  const dot = document.getElementById("cloud-sync-dot");
  const text = document.getElementById("cloud-sync-text");
  if (!badge || !dot || !text) return;

  text.textContent = label;
  badge.className = "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-medium border transition-soft shrink-0";

  if (state === "synced") {
    badge.classList.add("bg-emerald-50", "text-emerald-700", "border-emerald-200");
    dot.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
  } else if (state === "syncing") {
    badge.classList.add("bg-brand-50", "text-brand-700", "border-brand-200");
    dot.className = "w-1.5 h-1.5 rounded-full bg-brand-500 animate-pulse";
  } else if (state === "error") {
    badge.classList.add("bg-rose-50", "text-rose-700", "border-rose-200");
    dot.className = "w-1.5 h-1.5 rounded-full bg-rose-500";
  } else {
    badge.classList.add("bg-amber-50", "text-amber-700", "border-amber-200");
    dot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
  }
}

function getSafeDocId(rawId) {
  return String(rawId || "").trim().replace(/[^a-zA-Z0-9._-]/g, "_");
}

function sanitizeForFirestore(obj) {
  return JSON.parse(JSON.stringify(obj));
}

async function fetchReportPhotosFromCloud(safeId) {
  try {
    const snap = await getDocs(collection(db, COL_REPORTS, safeId, SUBCOL_FOTOS));
    const photos = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data && data.dataUrl) photos.push(data);
    });
    photos.sort((a, b) => (a._order ?? 0) - (b._order ?? 0));
    return photos;
  } catch (e) {
    console.warn("Fehler beim Laden der Cloud-Fotos:", e);
    return [];
  }
}

async function syncReportPhotosToCloud(safeId, photos) {
  const colRef = collection(db, COL_REPORTS, safeId, SUBCOL_FOTOS);
  const existingSnap = await getDocs(colRef);
  const validIds = new Set();

  for (let i = 0; i < (photos || []).length; i++) {
    const p = photos[i];
    if (!p || !p.dataUrl) continue;
    const pId = getSafeDocId(p.id || `foto_${i}`);
    validIds.add(pId);
    await setDoc(doc(colRef, pId), sanitizeForFirestore({ ...p, id: pId, _order: i }));
  }

  for (const d of existingSnap.docs) {
    if (!validIds.has(d.id)) {
      await deleteDoc(d.ref);
    }
  }
}

async function pushReportToCloud(report) {
  if (!isCloudReady || isApplyingCloudReports || !report || !report.id) return;
  const safeId = getSafeDocId(report.id);
  if (!safeId) return;

  try {
    setCloudSyncStatus("syncing", "Cloud: Sende...");
    const { photos, ...reportWithoutPhotos } = report;
    const payload = sanitizeForFirestore({
      ...reportWithoutPhotos,
      _photoCount: Array.isArray(photos) ? photos.length : 0,
      updatedAt: report.updatedAt || new Date().toISOString()
    });
    await setDoc(doc(db, COL_REPORTS, safeId), payload, { merge: true });
    await syncReportPhotosToCloud(safeId, photos || []);
    setCloudSyncStatus("synced", "Cloud: Synchron");
  } catch (e) {
    console.error("Cloud-Upload fehlgeschlagen:", e);
    setCloudSyncStatus("error", "Cloud: Fehler");
  }
}

async function pushAllReportsToCloud(reports) {
  if (!isCloudReady || isApplyingCloudReports || !Array.isArray(reports)) return;
  for (const rep of reports) {
    await pushReportToCloud(rep);
  }
}

async function deleteReportFromCloud(reportId) {
  if (!isCloudReady || isApplyingCloudReports || !reportId) return;
  const safeId = getSafeDocId(reportId);
  if (!safeId) return;

  try {
    setCloudSyncStatus("syncing", "Cloud: Lösche...");
    const photoSnap = await getDocs(collection(db, COL_REPORTS, safeId, SUBCOL_FOTOS));
    for (const d of photoSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, COL_REPORTS, safeId));
    setCloudSyncStatus("synced", "Cloud: Synchron");
  } catch (e) {
    console.error("Cloud-Löschen fehlgeschlagen:", e);
    setCloudSyncStatus("error", "Cloud: Fehler");
  }
}

async function pushMasterDataToCloud() {
  if (!isCloudReady || isApplyingCloudMasterData) return;
  try {
    setCloudSyncStatus("syncing", "Cloud: Stammdaten...");
    const payload = sanitizeForFirestore({
      masterData: loadMasterData(),
      companyProfile: loadCompanyProfile(),
      billingSettings: loadBillingSettings(),
      numbering: loadNumberingSettings(),
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, COL_META, "stammdaten"), payload, { merge: true });
    setCloudSyncStatus("synced", "Cloud: Synchron");
  } catch (e) {
    console.error("Cloud-Stammdaten-Upload fehlgeschlagen:", e);
    setCloudSyncStatus("error", "Cloud: Fehler");
  }
}

function attachRealtimeListeners() {
  if (unsubReports) unsubReports();
  if (unsubMeta) unsubMeta();

  unsubReports = onSnapshot(collection(db, COL_REPORTS), async (snapshot) => {
    if (snapshot.metadata.hasPendingWrites) return;
    isApplyingCloudReports = true;
    try {
      const localReports = loadSavedReports();
      const map = new Map(localReports.map((r) => [r.id, r]));
      let changed = false;

      for (const change of snapshot.docChanges()) {
        const data = change.doc.data();
        const repId = data.id || change.doc.id;
        if (change.type === "removed") {
          if (map.has(repId)) {
            map.delete(repId);
            changed = true;
          }
        } else {
          const existing = map.get(repId);
          const remoteTs = new Date(data.updatedAt || 0).getTime();
          const localTs = existing ? new Date(existing.updatedAt || 0).getTime() : -1;

          if (!existing || remoteTs > localTs) {
            const photos = (data._photoCount || 0) > 0
              ? await fetchReportPhotosFromCloud(change.doc.id)
              : (existing ? existing.photos : []);
            map.set(repId, normalizeReport({ ...data, id: repId, photos }));
            changed = true;
          }
        }
      }

      if (changed) {
        const merged = Array.from(map.values()).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
        await saveReportsToStorage(merged);
        if (typeof renderHistoryList === "function") renderHistoryList();
      }
      setCloudSyncStatus("synced", "Cloud: Synchron");
    } catch (e) {
      console.error("Fehler beim Verarbeiten des Cloud-Snapshots:", e);
    } finally {
      isApplyingCloudReports = false;
    }
  }, (err) => {
    console.warn("Firestore Reports-Listener Fehler:", err);
    setCloudSyncStatus("offline", "Cloud: Offline");
  });

  unsubMeta = onSnapshot(doc(db, COL_META, "stammdaten"), (docSnap) => {
    if (!docSnap.exists() || docSnap.metadata.hasPendingWrites) return;
    isApplyingCloudMasterData = true;
    try {
      const data = docSnap.data();
      if (data.masterData) saveMasterDataToStorage(data.masterData);
      if (data.companyProfile) saveCompanyProfileToStorage(data.companyProfile);
      if (data.billingSettings) saveBillingSettingsToStorage(data.billingSettings);
      if (data.numbering) saveNumberingSettingsToStorage(data.numbering);

      if (typeof refreshAutocompleteDatalists === "function") refreshAutocompleteDatalists();
      if (typeof applyCompanyBrandingToDOM === "function") applyCompanyBrandingToDOM();
      if (typeof renderMasterDataLists === "function") renderMasterDataLists();
      if (typeof updateTotals === "function") updateTotals();
    } finally {
      isApplyingCloudMasterData = false;
    }
  });
}

async function triggerManualCloudSync() {
  if (!isCloudReady) {
    showToast("Cloud-Verbindung wird aufgebaut...", "info");
    return;
  }
  setCloudSyncStatus("syncing", "Cloud: Abgleich...");
  await pushMasterDataToCloud();
  await pushAllReportsToCloud(loadSavedReports());
  setCloudSyncStatus("synced", "Cloud: Synchron");
  showToast("Cloud-Abgleich abgeschlossen.", "success");
}

window.CloudSync = {
  pushReport: pushReportToCloud,
  pushReports: pushAllReportsToCloud,
  deleteReport: deleteReportFromCloud,
  pushMasterData: pushMasterDataToCloud,
  syncNow: triggerManualCloudSync
};

function startCloudConnection() {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      isCloudReady = true;
      setCloudSyncStatus("synced", "Cloud: Synchron");
      attachRealtimeListeners();
    }
  });

  signInAnonymously(auth).catch((err) => {
    console.warn("Anonyme Cloud-Anmeldung fehlgeschlagen (Offline-Modus aktiv):", err);
    setCloudSyncStatus("offline", "Cloud: Offline");
  });

  document.getElementById("cloud-sync-badge")?.addEventListener("click", triggerManualCloudSync);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startCloudConnection);
} else {
  startCloudConnection();
}