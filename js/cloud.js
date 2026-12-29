/**
 * cloud.js – Firebase Firestore Cloud-Anbindung (inkl. Base64-Foto-Upload)
 * Projekt: Digitaler Leistungsnachweis
 */

let db = null;
let auth = null;
let isCloudReady = false;

/**
 * Initialisiert Firebase & Firestore sicher (mehrfacher Aufruf ist unproblematisch).
 * Erwartet window.firebaseConfig oder eine globale Variable firebaseConfig aus config.js.
 */
function initCloud() {
  if (isCloudReady && db) {
    return db;
  }

  if (typeof firebase === "undefined") {
    console.warn("[cloud.js] Firebase-SDK ist noch nicht geladen. Prüfe die <script>-Reihenfolge in index.html.");
    return null;
  }

  const cfg =
    (typeof window !== "undefined" && window.firebaseConfig) ||
    (typeof firebaseConfig !== "undefined" ? firebaseConfig : null);

  if (!cfg || !cfg.apiKey || !cfg.projectId) {
    console.warn("[cloud.js] Keine gültige firebaseConfig gefunden. Bitte config.js prüfen.");
    return null;
  }

  try {
    if (!firebase.apps || firebase.apps.length === 0) {
      firebase.initializeApp(cfg);
    }

    db = firebase.firestore();
    auth = typeof firebase.auth === "function" ? firebase.auth() : null;
    isCloudReady = true;

    console.log("[cloud.js] Firestore erfolgreich initialisiert (Projekt:", cfg.projectId + ").");
    return db;
  } catch (err) {
    console.error("[cloud.js] Fehler bei der Firebase-Initialisierung:", err);
    return null;
  }
}

/**
 * Stellt sicher, dass eine gültige Firestore-Instanz bereitsteht.
 */
function getDb() {
  if (db) return db;
  return initCloud();
}

/**
 * Prüft grob die Byte-Größe eines Base64-Data-URL-Strings.
 */
function estimateBase64Bytes(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return 0;
  const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return Math.ceil((base64Part.length * 3) / 4);
}

/**
 * Lädt ein einzelnes Foto als Base64-String in die Firestore-Collection 'photos'.
 * @param {string} recordId - ID des zugehörigen Leistungsnachweises
 * @param {string} photoId - Eindeutige ID des Fotos
 * @param {string} base64DataUrl - Bild als data:image/jpeg;base64,...
 * @param {object} meta - Optionale Zusatzdaten (z. B. Dateiname, Beschreibung)
 */
async function uploadSinglePhotoToCloud(recordId, photoId, base64DataUrl, meta = {}) {
  const firestore = getDb();
  if (!firestore) {
    console.warn("[cloud.js] Keine Firestore-Instanz verfügbar (Offline-Modus).");
    return { ok: false, offline: true, error: "Keine Firestore-Instanz verfügbar." };
  }

  const sizeBytes = estimateBase64Bytes(base64DataUrl);
  const maxSafeBytes = 900 * 1024; // ~900 KB Sicherheitsgrenze unter dem 1-MB-Firestore-Limit
  if (sizeBytes > maxSafeBytes) {
    const kb = Math.round(sizeBytes / 1024);
    const msg = `Bild ist zu groß (${kb} KB). Firestore erlaubt maximal ca. 900 KB als Base64 pro Dokument.`;
    console.error("[cloud.js]", msg);
    return { ok: false, offline: false, error: msg };
  }

  try {
    const docId = `${recordId}_${photoId}`;
    await firestore.collection("photos").doc(docId).set({
      recordId: String(recordId),
      photoId: String(photoId),
      dataUrl: base64DataUrl,
      name: meta.name || `${photoId}.jpg`,
      note: meta.note || "",
      sizeBytes,
      updatedAt: new Date().toISOString()
    }, { merge: true });

    console.log(`[cloud.js] Foto '${docId}' erfolgreich hochgeladen (${Math.round(sizeBytes / 1024)} KB).`);
    return { ok: true, id: docId };
  } catch (err) {
    console.error("[cloud.js] Foto-Upload fehlgeschlagen:", err.code || err.message, err);
    return { ok: false, offline: false, error: err.message || String(err) };
  }
}

/**
 * Lädt alle Fotos zu einem Leistungsnachweis aus Firestore.
 * @param {string} recordId
 */
async function fetchPhotosFromCloud(recordId) {
  const firestore = getDb();
  if (!firestore) {
    console.warn("[cloud.js] Keine Firestore-Instanz verfügbar (Offline-Modus).");
    return [];
  }

  try {
    const snapshot = await firestore
      .collection("photos")
      .where("recordId", "==", String(recordId))
      .get();

    const photos = [];
    snapshot.forEach((doc) => {
      photos.push({ id: doc.id, ...doc.data() });
    });
    return photos;
  } catch (err) {
    console.error("[cloud.js] Fehler beim Laden der Fotos:", err.code || err.message, err);
    return [];
  }
}

/**
 * Löscht ein Foto aus der Firestore-Collection 'photos'.
 */
async function deletePhotoFromCloud(recordId, photoId) {
  const firestore = getDb();
  if (!firestore) {
    return { ok: false, offline: true };
  }

  try {
    const docId = `${recordId}_${photoId}`;
    await firestore.collection("photos").doc(docId).delete();
    return { ok: true };
  } catch (err) {
    console.error("[cloud.js] Fehler beim Löschen des Fotos:", err.code || err.message, err);
    return { ok: false, error: err.message || String(err) };
  }
}

/**
 * Speichert einen Leistungsnachweis in der Collection 'reports'.
 */
async function saveReportToCloud(recordId, reportData) {
  const firestore = getDb();
  if (!firestore) {
    console.warn("[cloud.js] Keine Firestore-Instanz verfügbar (Offline-Modus).");
    return { ok: false, offline: true };
  }

  try {
    await firestore.collection("reports").doc(String(recordId)).set({
      ...reportData,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    return { ok: true };
  } catch (err) {
    console.error("[cloud.js] Fehler beim Speichern des Berichts:", err.code || err.message, err);
    return { ok: false, error: err.message || String(err) };
  }
}

// Sofort beim Laden einmalig versuchen zu initialisieren
document.addEventListener("DOMContentLoaded", () => {
  initCloud();
});

// Funktionen global verfügbar machen
window.Cloud = {
  initCloud,
  getDb,
  uploadSinglePhotoToCloud,
  fetchPhotosFromCloud,
  deletePhotoFromCloud,
  saveReportToCloud
};
