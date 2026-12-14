import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAnalytics, isSupported as isAnalyticsSupported } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-analytics.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  writeBatch,
  collection,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAbHvHz17xkJJanhvsom-zyw4H2lg918ys",
  authDomain: "nachweis-5e6ac.firebaseapp.com",
  projectId: "nachweis-5e6ac",
  storageBucket: "nachweis-5e6ac.firebasestorage.app",
  messagingSenderId: "703975851475",
  appId: "1:703975851475:web:165bc09a96a2c29a7d9b26",
  measurementId: "G-LW6J3LLCZB"
};

// Mandanten-Schlüssel
const TENANT_ID = "schreinerei_edwin_felten";

const badgeEl = document.getElementById("cloud-sync-badge");
const dotEl = document.getElementById("cloud-sync-dot");
const textEl = document.getElementById("cloud-sync-text");

function setSyncStatus(state, label) {
  if (!badgeEl || !dotEl || !textEl) return;
  textEl.textContent = label;
  if (state === "online") {
    badgeEl.className = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-soft";
    dotEl.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
  } else if (state === "syncing") {
    badgeEl.className = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 transition-soft";
    dotEl.className = "w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse";
  } else if (state === "offline") {
    badgeEl.className = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-soft";
    dotEl.className = "w-1.5 h-1.5 rounded-full bg-amber-500";
  } else {
    badgeEl.className = "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-soft";
    dotEl.className = "w-1.5 h-1.5 rounded-full bg-rose-500";
  }
}

// Sichere Standard-API (Fallback falls Firebase im file://-Modus blockiert ist)
window.StundenzettelCloud = {
  pushMasterData: async () => {},
  pushReportPhotos: async (_id, photos = []) => photos,
  fetchReportPhotos: async () => [],
  pushReport: async () => {},
  deleteReport: async () => {},
  syncAllNow: async () => {}
};

let db = null;
let auth = null;
let isReady = false;
let isApplyingRemote = false;
let listenersAttached = false;

// Hilfsfunktion: Löscht Dokument-Referenzen in sicheren 450er Batches (Firestore-Limit: 500)
async function deleteDocRefsInBatches(database, docRefs) {
  const CHUNK_SIZE = 450;
  for (let i = 0; i < docRefs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(database);
    docRefs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

try {
  const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

  isAnalyticsSupported().then((supported) => {
    if (supported && window.location.protocol.startsWith("http")) {
      try { getAnalytics(app); } catch (e) {}
    }
  }).catch(() => {});

  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });

  auth = getAuth(app);

  const masterDocRef = doc(db, "tenants", TENANT_ID, "config", "masterData");
  const reportsColRef = collection(db, "tenants", TENANT_ID, "reports");

  const getSafeDocId = (id) => String(id).replace(/[^a-zA-Z0-9_-]/g, "_");
  const getPhotosColRef = (reportId) => collection(db, "tenants", TENANT_ID, "reports", getSafeDocId(reportId), "fotos");

  window.StundenzettelCloud = {
    pushMasterData: async (masterDataObj, savedTermsObj) => {
      if (!db || !isReady || isApplyingRemote || !masterDataObj) return;
      try {
        setSyncStatus("syncing", "Cloud: Speichert...");
        await setDoc(masterDocRef, {
          masterData: JSON.parse(JSON.stringify(masterDataObj)),
          savedTerms: JSON.parse(JSON.stringify(savedTermsObj || {})),
          updatedAt: masterDataObj.updatedAt || new Date().toISOString(),
          serverUpdatedAt: serverTimestamp()
        }, { merge: true });
        setSyncStatus(navigator.onLine ? "online" : "offline", navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)");
      } catch (err) {
        console.warn("Firestore pushMasterData Fehler:", err);
        setSyncStatus("error", "Cloud: Rechte/Netz prüfen");
      }
    },

    pushReportPhotos: async (reportId, photosArray = [], forceAll = false) => {
      if (!db || !isReady || !reportId) return photosArray;
      const safeReportDocId = getSafeDocId(reportId);
      const photosCol = getPhotosColRef(reportId);
      const validIds = new Set();
      const updatedPhotos = [];

      try {
        // Elterndokument sicherstellen (verhindert verwaiste Subcollections)
        if (photosArray.length > 0 && window.StundenzettelApp?.getState) {
          const st = window.StundenzettelApp.getState();
          const rep = (st.currentReport && st.currentReport.id === reportId)
            ? st.currentReport
            : (st.savedReports || []).find((r) => r.id === reportId);
          if (rep) {
            const stub = JSON.parse(JSON.stringify(rep));
            stub.fotos = [];
            stub.cloudPhotoCount = photosArray.length;
            await setDoc(doc(reportsColRef, safeReportDocId), {
              ...stub,
              serverUpdatedAt: serverTimestamp()
            }, { merge: true });
          }
        }

        for (const photo of photosArray) {
          if (!photo || !photo.id || !photo.dataUrl) continue;
          const safePhotoId = getSafeDocId(photo.id);
          validIds.add(safePhotoId);

          if (photo.dataUrl.length > 940000) {
            console.warn(`Foto ${safePhotoId} > 940 KB, Cloud-Upload übersprungen.`);
            updatedPhotos.push({ ...photo, cloudSynced: false });
            continue;
          }

          // Bereits synchronisierte Fotos nur bei explizitem forceAll oder Metadaten-Update erneut schreiben
          if (photo.cloudSynced && !forceAll) {
            await setDoc(doc(photosCol, safePhotoId), {
              caption: photo.caption || "",
              tag: photo.tag || "",
              serverUpdatedAt: serverTimestamp()
            }, { merge: true });
            updatedPhotos.push({ ...photo, cloudSynced: true });
            continue;
          }

          await setDoc(doc(photosCol, safePhotoId), {
            id: photo.id,
            dataUrl: photo.dataUrl,
            width: photo.width || 640,
            height: photo.height || 480,
            caption: photo.caption || "",
            tag: photo.tag || "",
            timestamp: photo.timestamp || "",
            gpsText: photo.gpsText || "",
            serverUpdatedAt: serverTimestamp()
          }, { merge: true });

          updatedPhotos.push({ ...photo, cloudSynced: true });
        }

        // Gelöschte Fotos aus der Sub-Collection bereinigen
        const existingSnap = await getDocs(photosCol);
        const refsToDelete = [];
        existingSnap.forEach((docSnap) => {
          if (!validIds.has(docSnap.id)) {
            refsToDelete.push(docSnap.ref);
          }
        });
        if (refsToDelete.length > 0) {
          await deleteDocRefsInBatches(db, refsToDelete);
        }

        return updatedPhotos;
      } catch (err) {
        console.warn("Firestore pushReportPhotos Fehler:", err);
        return photosArray;
      }
    },

    fetchReportPhotos: async (reportId) => {
      if (!db || !isReady || !reportId) return [];
      try {
        const snap = await getDocs(getPhotosColRef(reportId));
        const loaded = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d && d.dataUrl) {
            loaded.push({
              id: d.id || docSnap.id,
              dataUrl: d.dataUrl,
              width: d.width || 640,
              height: d.height || 480,
              caption: d.caption || "",
              tag: d.tag || "",
              timestamp: d.timestamp || "",
              gpsText: d.gpsText || "",
              cloudSynced: true
            });
          }
        });
        return loaded;
      } catch (err) {
        console.warn("Firestore fetchReportPhotos Fehler:", err);
        return [];
      }
    },

    pushReport: async (reportObj) => {
      if (!db || !isReady || !reportObj?.id || isApplyingRemote) return;
      try {
        setSyncStatus("syncing", "Cloud: Speichert...");
        const safeDocId = getSafeDocId(reportObj.id);
        const cleanReport = JSON.parse(JSON.stringify(reportObj));
        const localPhotos = Array.isArray(cleanReport.fotos) ? cleanReport.fotos : [];

        // 1. Fotos in Sub-Collection hochladen
        const syncedPhotos = await window.StundenzettelCloud.pushReportPhotos(reportObj.id, localPhotos, false);
        if (window.StundenzettelApp?.updateLocalPhotoSyncState) {
          window.StundenzettelApp.updateLocalPhotoSyncState(reportObj.id, syncedPhotos);
        }

        // 2. Hauptdokument ohne Base64-Bilder speichern (< 1 MiB)
        cleanReport.cloudPhotoCount = syncedPhotos.filter((p) => p.cloudSynced).length;
        cleanReport.fotos = [];

        const payload = {
          ...cleanReport,
          serverUpdatedAt: serverTimestamp()
        };
        const approxBytes = new TextEncoder().encode(JSON.stringify(cleanReport)).length;
        if (approxBytes > 900000) {
          console.warn(`Firestore 1-MB-Schutz aktiv (${approxBytes} Bytes): Base64-Signaturen werden nur lokal gespeichert.`);
          if (payload.signatures && typeof payload.signatures === "object") {
            if (typeof payload.signatures.contractor === "string" && payload.signatures.contractor.startsWith("data:")) {
              payload.signatures.contractor = "";
            }
            if (typeof payload.signatures.customer === "string" && payload.signatures.customer.startsWith("data:")) {
              payload.signatures.customer = "";
            }
          }
          if (typeof payload.unterschriftAuftragnehmer === "string" && payload.unterschriftAuftragnehmer.startsWith("data:")) {
            payload.unterschriftAuftragnehmer = "";
          }
          if (typeof payload.unterschriftKunde === "string" && payload.unterschriftKunde.startsWith("data:")) {
            payload.unterschriftKunde = "";
          }
        }

        await setDoc(doc(reportsColRef, safeDocId), payload, { merge: true });
        setSyncStatus(navigator.onLine ? "online" : "offline", navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)");
      } catch (err) {
        console.warn("Firestore pushReport Fehler:", err);
        setSyncStatus("error", "Cloud: Rechte/Netz prüfen");
      }
    },

    deleteReport: async (reportId) => {
      if (!db || !isReady || !reportId || isApplyingRemote) return;
      try {
        const safeDocId = getSafeDocId(reportId);
        const snap = await getDocs(getPhotosColRef(reportId));
        if (!snap.empty) {
          const refs = [];
          snap.forEach((d) => refs.push(d.ref));
          await deleteDocRefsInBatches(db, refs);
        }
        await deleteDoc(doc(reportsColRef, safeDocId));
      } catch (err) {
        console.warn("Firestore deleteReport Fehler:", err);
      }
    },

    syncAllNow: async () => {
      if (!db || !isReady || !window.StundenzettelApp) return;
      const state = window.StundenzettelApp.getState();
      setSyncStatus("syncing", "Cloud: Abgleich...");
      try {
        await window.StundenzettelCloud.pushMasterData(state.masterData, state.savedTerms);
        for (const rep of state.savedReports) {
          await window.StundenzettelCloud.pushReport(rep);
        }
        setSyncStatus(navigator.onLine ? "online" : "offline", navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)");
        window.StundenzettelApp.notify("Alle Stammdaten, Nachweise & Fotos mit Firebase abgeglichen.", "success");
      } catch (err) {
        setSyncStatus("error", "Cloud: Fehler beim Abgleich");
      }
    }
  };

  if (badgeEl) {
    badgeEl.addEventListener("click", () => {
      window.StundenzettelCloud.syncAllNow();
    });
  }

  window.addEventListener("online", () => {
    if (isReady) {
      setSyncStatus("online", "Cloud: Synchron");
      window.StundenzettelCloud.syncAllNow();
    }
  });

  window.addEventListener("offline", () => {
    setSyncStatus("offline", "Offline (lokal aktiv)");
  });

  function attachRealtimeListeners() {
    if (listenersAttached) return;
    listenersAttached = true;

    onSnapshot(masterDocRef, { includeMetadataChanges: true }, (snap) => {
      const fromCache = snap.metadata.fromCache;
      setSyncStatus(
        !navigator.onLine ? "offline" : (fromCache ? "syncing" : "online"),
        !navigator.onLine ? "Offline (lokal aktiv)" : (fromCache ? "Cloud: Cache..." : "Cloud: Synchron")
      );

      if (snap.exists() && window.StundenzettelApp) {
        const data = snap.data();
        const localState = window.StundenzettelApp.getState();
        const localTs = new Date(localState.masterData?.updatedAt || 0).getTime();
        const remoteTs = new Date(data.updatedAt || 0).getTime();

        if (remoteTs > localTs) {
          isApplyingRemote = true;
          try {
            window.StundenzettelApp.applyCloudMasterData(data.masterData, data.savedTerms);
          } finally {
            isApplyingRemote = false;
          }
        }
      } else if (!snap.exists() && window.StundenzettelApp && navigator.onLine && !fromCache) {
        const localState = window.StundenzettelApp.getState();
        window.StundenzettelCloud.pushMasterData(localState.masterData, localState.savedTerms);
      }
    }, (err) => {
      console.warn("Firestore MasterData Snapshot-Fehler:", err);
      setSyncStatus("error", "Cloud: Zugriff blockiert");
    });

    onSnapshot(reportsColRef, { includeMetadataChanges: true }, (querySnap) => {
      if (!window.StundenzettelApp) return;

      const remoteReports = [];
      const removedIds = [];

      querySnap.docChanges().forEach((change) => {
        if (change.type === "removed") {
          const removedId = change.doc.data()?.id || change.doc.id;
          if (removedId) removedIds.push(removedId);
        }
      });

      querySnap.forEach((docSnap) => {
        const data = docSnap.data();
        if (data) {
          remoteReports.push({
            ...data,
            id: data.id || docSnap.id
          });
        }
      });

      isApplyingRemote = true;
      try {
        removedIds.forEach((id) => {
          window.StundenzettelApp.removeCloudReportLocally(id);
        });

        if (remoteReports.length > 0 && typeof window.StundenzettelApp.syncCloudReportsSnapshot === "function") {
          window.StundenzettelApp.syncCloudReportsSnapshot(remoteReports);
        } else if (remoteReports.length > 0) {
          window.StundenzettelApp.applyCloudReports(remoteReports);
        }
      } finally {
        isApplyingRemote = false;
      }
    }, (err) => {
      console.warn("Firestore Reports Snapshot-Fehler:", err);
      setSyncStatus("error", "Cloud: Berichte-Sync gestört");
    });
  }

  onAuthStateChanged(auth, (user) => {
    if (user) {
      isReady = true;
      attachRealtimeListeners();
    }
  });

  signInAnonymously(auth).catch((authErr) => {
    console.warn("Anonyme Firebase-Anmeldung fehlgeschlagen:", authErr);
    isReady = true;
    attachRealtimeListeners();
  });

} catch (initErr) {
  console.warn("Firebase konnte nicht initialisiert werden (Offline-Modus aktiv):", initErr);
  setSyncStatus("offline", "Offline (nur lokal)");
}