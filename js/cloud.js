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

// Mandanten-Schlüssel (kann bei Bedarf angepasst werden, um mehrere Betriebe zu trennen)
const TENANT_ID = "schreinerei_edwin_felten";

const badgeEl = document.getElementById("cloud-sync-badge");
const dotEl = document.getElementById("cloud-sync-dot");
const textEl = document.getElementById("cloud-sync-text");

/**
 * Zeigt eine sichtbare Status-Meldung im <div id="cloudStatus"> Banner an (Light-Mode).
 * Bei Erfolg oder Info blendet sie sich nur dezent ein, bei Fehlern bleibt sie klar lesbar stehen.
 */
function setCloudBanner(message, type = "info") {
  const el = document.getElementById("cloudStatus");
  if (!el) return;

  if (!message) {
    el.style.display = "none";
    el.textContent = "";
    return;
  }

  const styles = {
    info:    { bg: "#eef2ff", color: "#1e3a8a", border: "1px solid #c7d2fe" },
    success: { bg: "#ecfdf5", color: "#065f46", border: "1px solid #a7f3d0" },
    error:   { bg: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca" }
  };

  const s = styles[type] || styles.info;
  el.textContent = message;
  el.style.display = "block";
  el.style.backgroundColor = s.bg;
  el.style.color = s.color;
  el.style.border = s.border;
}

/**
 * Übersetzt Firebase-Fehlercodes in verständliche deutsche Meldungen.
 */
function formatFirebaseError(err) {
  const code = err?.code || "";
  const msg = err?.message || "";

  if (code === "permission-denied") {
    return "Keine Berechtigung (permission-denied). Bitte Firestore-Regeln und Anmeldung prüfen.";
  }
  if (code === "unavailable" || code === "network-request-failed") {
    return "Keine Verbindung zur Cloud. Daten bleiben vorerst lokal gespeichert.";
  }
  if (code === "invalid-argument" && msg.includes("maximum allowed size")) {
    return "Datensatz zu groß (über 1 MB). Bitte weniger oder kleinere Fotos anhängen.";
  }
  if (code === "unauthenticated") {
    return "Nicht angemeldet (unauthenticated). Anonyme Anmeldung in Firebase prüfen.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Anonyme Anmeldung ist in der Firebase Console (Authentication → Sign-in method) deaktiviert.";
  }
  return `Sync-Fehler: ${msg || code || "Unbekannter Fehler"}`;
}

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

let db = null;
let auth = null;
let isReady = false;
let isApplyingRemote = false;
let listenersAttached = false;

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
  const getPhotosColRef = (reportId) =>
    collection(db, "tenants", TENANT_ID, "reports", getSafeDocId(reportId), "fotos");


/**
 * Komprimiert ein Base64-DataURL-Foto schrittweise (Qualität & Auflösung),
 * bis es sicher unter dem Firestore-Limit (~900.000 Zeichen Base64) liegt.
 */
async function compressDataUrlForCloud(dataUrl, maxLen = 900000) {
  if (!dataUrl || typeof dataUrl !== "string" || dataUrl.length <= maxLen) {
    return { dataUrl, width: null, height: null, compressed: false };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width || 1280;
        let height = img.naturalHeight || img.height || 960;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        let quality = 0.82;
        let scale = 1;
        let result = dataUrl;
        let attempts = 0;

        while (result.length > maxLen && attempts < 12) {
          const w = Math.max(320, Math.round(width * scale));
          const h = Math.max(240, Math.round(height * scale));
          canvas.width = w;
          canvas.height = h;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          result = canvas.toDataURL("image/jpeg", quality);

          if (result.length > maxLen) {
            if (quality > 0.45) {
              quality -= 0.12;
            } else {
              scale *= 0.8;
              quality = 0.72;
            }
          }
          attempts++;
        }

        resolve({
          dataUrl: result,
          width: canvas.width || width,
          height: canvas.height || height,
          compressed: result.length < dataUrl.length
        });
      } catch (e) {
        console.warn("Foto-Komprimierung fehlgeschlagen:", e);
        resolve({ dataUrl, width: null, height: null, compressed: false });
      }
    };
    img.onerror = () => resolve({ dataUrl, width: null, height: null, compressed: false });
    img.src = dataUrl;
  });
}

  window.StundenzettelCloud = {
    pushMasterData: async (masterDataObj, savedTermsObj) => {
      if (!db || !isReady || isApplyingRemote) return;
      try {
        setSyncStatus("syncing", "Cloud: Speichert...");
        await setDoc(masterDocRef, {
          masterData: JSON.parse(JSON.stringify(masterDataObj)),
          savedTerms: JSON.parse(JSON.stringify(savedTermsObj || {})),
          updatedAt: masterDataObj.updatedAt || new Date().toISOString(),
          serverUpdatedAt: serverTimestamp()
        }, { merge: true });
        setCloudBanner("");
        setSyncStatus(
          navigator.onLine ? "online" : "offline",
          navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)"
        );
      } catch (err) {
        console.error("Firestore pushMasterData Fehler:", err);
        setSyncStatus("error", "Cloud: Rechte/Netz prüfen");
        setCloudBanner("Stammdaten: " + formatFirebaseError(err), "error");
      }
    },

    pushReportPhotos: async (reportId, photosArray = []) => {
      if (!db || !isReady || !reportId) return photosArray;
      const safeReportDocId = getSafeDocId(reportId);
      const photosCol = getPhotosColRef(reportId);
      const validIds = new Set();
      const updatedPhotos = [];

      try {
        // Sicherstellen, dass das Elterndokument existiert (verhindert verwaiste Foto-Subcollections)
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

          let uploadDataUrl = photo.dataUrl;
          let uploadWidth = photo.width || 640;
          let uploadHeight = photo.height || 480;

          if (uploadDataUrl.length > 900000) {
            setCloudBanner(`Foto ${safePhotoId} wird für den Cloud-Upload komprimiert...`, "info");
            const comp = await compressDataUrlForCloud(uploadDataUrl, 900000);
            if (comp && comp.dataUrl) {
              uploadDataUrl = comp.dataUrl;
              if (comp.width) uploadWidth = comp.width;
              if (comp.height) uploadHeight = comp.height;
            }
          }

          if (uploadDataUrl.length > 940000) {
            console.warn(`Foto ${safePhotoId} > 940 KB trotz Komprimierung, Cloud-Upload übersprungen.`);
            updatedPhotos.push({ ...photo, cloudSynced: false });
            setCloudBanner(`Foto ${safePhotoId} ist selbst nach Komprimierung größer als 940 KB und wurde nur lokal gespeichert.`, "error");
            continue;
          }

          await setDoc(doc(photosCol, safePhotoId), {
            id: photo.id,
            dataUrl: uploadDataUrl,
            width: uploadWidth,
            height: uploadHeight,
            caption: photo.caption || "",
            tag: photo.tag || "",
            timestamp: photo.timestamp || "",
            gpsText: photo.gpsText || "",
            serverUpdatedAt: serverTimestamp()
          }, { merge: true });

          updatedPhotos.push({
            ...photo,
            dataUrl: uploadDataUrl,
            width: uploadWidth,
            height: uploadHeight,
            cloudSynced: true
          });
        }

        // Gelöschte Fotos aus der Sub-Collection bereinigen
        const existingSnap = await getDocs(photosCol);
        const batch = writeBatch(db);
        let hasDeletes = false;
        existingSnap.forEach((docSnap) => {
          if (!validIds.has(docSnap.id)) {
            batch.delete(docSnap.ref);
            hasDeletes = true;
          }
        });
        if (hasDeletes) await batch.commit();

        return updatedPhotos;
      } catch (err) {
        console.error("Firestore pushReportPhotos Fehler:", err);
        setCloudBanner("Foto-Upload: " + formatFirebaseError(err), "error");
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
        console.error("Firestore fetchReportPhotos Fehler:", err);
        setCloudBanner("Fotos laden: " + formatFirebaseError(err), "error");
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
        const syncedPhotos = await window.StundenzettelCloud.pushReportPhotos(reportObj.id, localPhotos);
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
        setCloudBanner("");
        setSyncStatus(
          navigator.onLine ? "online" : "offline",
          navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)"
        );
      } catch (err) {
        console.error("Firestore pushReport Fehler:", err);
        setSyncStatus("error", "Cloud: Rechte/Netz prüfen");
        setCloudBanner("Bericht speichern: " + formatFirebaseError(err), "error");
      }
    },

    deleteReport: async (reportId) => {
      if (!db || !isReady || !reportId || isApplyingRemote) return;
      try {
        const safeDocId = getSafeDocId(reportId);
        // Erst alle Fotos in der Sub-Collection löschen
        const snap = await getDocs(getPhotosColRef(reportId));
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
        // Danach das Hauptdokument löschen
        await deleteDoc(doc(reportsColRef, safeDocId));
        setCloudBanner("");
      } catch (err) {
        console.error("Firestore deleteReport Fehler:", err);
        setCloudBanner("Bericht löschen: " + formatFirebaseError(err), "error");
      }
    },

    syncAllNow: async () => {
      if (!db || !isReady || !window.StundenzettelApp) return;
      const state = window.StundenzettelApp.getState();
      setSyncStatus("syncing", "Cloud: Abgleich...");
      setCloudBanner("Gleiche alle Daten mit der Cloud ab...", "info");
      try {
        await window.StundenzettelCloud.pushMasterData(state.masterData, state.savedTerms);
        for (const rep of state.savedReports) {
          await window.StundenzettelCloud.pushReport(rep);
        }
        setSyncStatus(
          navigator.onLine ? "online" : "offline",
          navigator.onLine ? "Cloud: Synchron" : "Offline (gepuffert)"
        );
        const jetzt = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
        setCloudBanner(`Abgleich abgeschlossen (${jetzt} Uhr).`, "success");
        window.StundenzettelApp.notify("Alle Stammdaten, Nachweise & Fotos mit Firebase abgeglichen.", "success");
      } catch (err) {
        console.error("Firestore syncAllNow Fehler:", err);
        setSyncStatus("error", "Cloud: Fehler beim Abgleich");
        setCloudBanner("Abgleich fehlgeschlagen: " + formatFirebaseError(err), "error");
      }
    }
  };

  if (badgeEl) {
    badgeEl.addEventListener("click", () => {
      if (window.StundenzettelCloud?.syncAllNow) {
        window.StundenzettelCloud.syncAllNow();
      }
    });
  }

  window.addEventListener("online", () => {
    if (isReady) {
      setSyncStatus("online", "Cloud: Synchron");
      setCloudBanner("");
      if (window.StundenzettelCloud?.syncAllNow) {
        window.StundenzettelCloud.syncAllNow();
      }
    }
  });
  window.addEventListener("offline", () => {
    setSyncStatus("offline", "Offline (lokal aktiv)");
    setCloudBanner("Keine Internetverbindung. Änderungen werden lokal gepuffert.", "info");
  });

  function attachRealtimeListeners() {
    if (listenersAttached) return;
    listenersAttached = true;

    if (window.StundenzettelApp?.getState) {
      const st = window.StundenzettelApp.getState();
      if (st.currentReport && (!Array.isArray(st.currentReport.fotos) || st.currentReport.fotos.length === 0) && Number(st.currentReport.cloudPhotoCount || 0) > 0) {
        const btnReload = document.getElementById("btn-reload-cloud-photos");
        if (btnReload) btnReload.click();
      }
    }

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
      } else if (!snap.exists() && window.StundenzettelApp && navigator.onLine) {
        const localState = window.StundenzettelApp.getState();
        window.StundenzettelCloud.pushMasterData(localState.masterData, localState.savedTerms);
      }
    }, (err) => {
      console.error("Firestore MasterData Snapshot-Fehler:", err);
      setSyncStatus("error", "Cloud: Zugriff blockiert");
      setCloudBanner("Stammdaten-Sync: " + formatFirebaseError(err), "error");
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
      console.error("Firestore Reports Snapshot-Fehler:", err);
      setSyncStatus("error", "Cloud: Berichte-Sync gestört");
      setCloudBanner("Berichte-Sync: " + formatFirebaseError(err), "error");
    });
  }

  onAuthStateChanged(auth, (user) => {
    if (user) {
      isReady = true;
      attachRealtimeListeners();
    }
  });

  signInAnonymously(auth).catch((authErr) => {
    console.error("Anonyme Firebase-Anmeldung fehlgeschlagen:", authErr);
    setCloudBanner("Anmeldung fehlgeschlagen: " + formatFirebaseError(authErr), "error");
    isReady = true;
    attachRealtimeListeners();
  });

} catch (initErr) {
  console.error("Firebase konnte nicht initialisiert werden (Offline-Modus aktiv):", initErr);
  setSyncStatus("offline", "Offline (nur lokal)");
  setCloudBanner("Cloud-Initialisierung fehlgeschlagen: " + formatFirebaseError(initErr), "error");
}
