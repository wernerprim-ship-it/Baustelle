/**
 * cloud.js - Firebase Cloud Firestore Synchronisation für Digitaler Leistungsnachweis
 * Enthält robuste Foto-Speicherung (Subcollection documents/{docId}/photos/{photoId}),
 * automatische Bildkomprimierung (< 750 KB Base64) und sichere Fehlerbehandlung.
 */

const Cloud = (function () {
  let db = null;
  let auth = null;
  let isInitialized = false;
  let currentUser = null;

  const MAX_PHOTO_BASE64_LENGTH = 750000; // ca. 750 KB Sicherheitspuffer unter dem 1-MB-Firestore-Limit

  /**
   * Initialisiert Firebase Auth & Firestore (mit Offline-Persistenz)
   */
  async function init(firebaseConfig) {
    if (isInitialized) return true;

    try {
      if (typeof firebase === "undefined") {
        console.warn("[Cloud.init] Firebase SDK wurde nicht geladen.");
        return false;
      }

      if (!firebase.apps.length) {
        if (firebaseConfig) {
          firebase.initializeApp(firebaseConfig);
        } else if (window.FIREBASE_CONFIG) {
          firebase.initializeApp(window.FIREBASE_CONFIG);
        } else {
          console.warn("[Cloud.init] Keine Firebase-Konfiguration gefunden.");
          return false;
        }
      }

      db = firebase.firestore();
      auth = firebase.auth();

      // Offline-Persistenz aktivieren (optional, Fehler ignorieren falls mehrere Tabs offen)
      try {
        await db.enablePersistence({ synchronizeTabs: true });
      } catch (err) {
        if (err.code === "failed-precondition") {
          console.warn("[Cloud.init] Offline-Persistenz nur in einem Tab aktiv.");
        } else if (err.code === "unimplemented") {
          console.warn("[Cloud.init] Browser unterstützt keine Firestore-Offline-Persistenz.");
        }
      }

      // Anonyme Anmeldung, falls noch kein User angemeldet ist
      await new Promise((resolve) => {
        const unsubscribe = auth.onAuthStateChanged(async (user) => {
          unsubscribe();
          if (user) {
            currentUser = user;
            resolve(user);
          } else {
            try {
              const cred = await auth.signInAnonymously();
              currentUser = cred.user;
              resolve(currentUser);
            } catch (authErr) {
              console.error("[Cloud.init] Anonyme Anmeldung fehlgeschlagen:", authErr.code, authErr.message);
              resolve(null);
            }
          }
        });
      });

      isInitialized = true;
      console.log("[Cloud.init] Firebase erfolgreich initialisiert.", currentUser ? `UID: ${currentUser.uid}` : "ohne Auth");
      return true;
    } catch (error) {
      console.error("[Cloud.init] Fehler bei der Initialisierung:", error.code || error.name, error.message);
      return false;
    }
  }

  /**
   * Komprimiert eine Bild-Data-URL sicher für Firestore (Ziel: < 750 KB Base64)
   */
  function compressImageForFirestore(dataUrl, maxWidth = 1280, startQuality = 0.72) {
    return new Promise((resolve, reject) => {
      if (!dataUrl || typeof dataUrl !== "string") {
        return reject(new Error("Ungültige Bilddaten (leer oder kein String)."));
      }

      // Bereits klein genug?
      if (dataUrl.length <= MAX_PHOTO_BASE64_LENGTH && dataUrl.startsWith("data:image/jpeg")) {
        return resolve(dataUrl);
      }

      const img = new Image();
      img.onload = () => {
        try {
          let w = img.width;
          let h = img.height;

          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }

          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);

          let quality = startQuality;
          let result = canvas.toDataURL("image/jpeg", quality);

          // Schritt 1: Qualität schrittweise senken
          while (result.length > MAX_PHOTO_BASE64_LENGTH && quality > 0.35) {
            quality -= 0.1;
            result = canvas.toDataURL("image/jpeg", quality);
          }

          // Schritt 2: Notbremse – Abmessungen weiter reduzieren
          let scale = 0.75;
          while (result.length > MAX_PHOTO_BASE64_LENGTH && scale >= 0.4) {
            canvas.width = Math.max(320, Math.round(w * scale));
            canvas.height = Math.max(240, Math.round(h * scale));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            result = canvas.toDataURL("image/jpeg", 0.55);
            scale -= 0.15;
          }

          resolve(result);
        } catch (err) {
          reject(err);
        }
      };

      img.onerror = () => reject(new Error("Bild konnte für die Komprimierung nicht geladen werden."));
      img.src = dataUrl;
    });
  }

  /**
   * Hilfsfunktion: Erhält lokale Bilddaten (data) beim Mergen mit Remote-Metadaten
   */
  function mergeFotosWithLocal(remoteFotos = [], localFotos = []) {
    const localMap = new Map((localFotos || []).map((f) => [String(f.id), f]));
    return (remoteFotos || []).map((rf) => {
      const localMatch = localMap.get(String(rf.id));
      return {
        ...rf,
        data: rf.data || (localMatch ? localMatch.data : null)
      };
    });
  }

  /**
   * Speichert ein einzelnes Foto in die Subcollection documents/{docId}/photos/{photoId}
   */
  async function savePhoto(docId, fotoObj) {
    if (!db) {
      console.warn("[Cloud.savePhoto] Firestore ist nicht initialisiert.");
      return false;
    }
    if (!docId || !fotoObj || !fotoObj.id) {
      console.warn("[Cloud.savePhoto] Abgebrochen: docId oder fotoObj.id fehlt.", { docId, fotoObj });
      return false;
    }

    try {
      let payloadData = fotoObj.data;

      if (payloadData && payloadData.startsWith("data:image/")) {
        payloadData = await compressImageForFirestore(payloadData);
      } else if (!payloadData) {
        console.warn("[Cloud.savePhoto] Kein 'data'-Inhalt zum Hochladen vorhanden für Foto:", fotoObj.id);
        return false;
      }

      if (payloadData.length > 950000) {
        console.error(`[Cloud.savePhoto] Foto ${fotoObj.id} ist auch nach Komprimierung zu groß (${Math.round(payloadData.length / 1024)} KB).`);
        return false;
      }

      const photoRef = db
        .collection("documents")
        .doc(String(docId))
        .collection("photos")
        .doc(String(fotoObj.id));

      await photoRef.set(
        {
          id: String(fotoObj.id),
          name: fotoObj.name || "foto.jpg",
          caption: fotoObj.caption || "",
          timestamp: fotoObj.timestamp || Date.now(),
          data: payloadData,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      );

      console.log(`[Cloud.savePhoto] Erfolgreich gespeichert: ${fotoObj.id} (${Math.round(payloadData.length / 1024)} KB)`);
      return true;
    } catch (error) {
      console.error(`[Cloud.savePhoto] Fehler bei Foto ${fotoObj.id}:`, error.code || error.name, error.message);
      return false;
    }
  }

  /**
   * Lädt alle Fotos eines Dokuments aus der Subcollection documents/{docId}/photos
   */
  async function loadPhotos(docId) {
    if (!db || !docId) return [];
    try {
      const snapshot = await db
        .collection("documents")
        .doc(String(docId))
        .collection("photos")
        .get();

      const fotos = [];
      snapshot.forEach((doc) => {
        fotos.push({ id: doc.id, ...doc.data() });
      });
      return fotos;
    } catch (error) {
      console.error(`[Cloud.loadPhotos] Fehler beim Laden der Fotos für ${docId}:`, error.code || error.name, error.message);
      return [];
    }
  }

  /**
   * Löscht ein Foto zuverlässig aus der Subcollection documents/{docId}/photos/{photoId}
   */
  async function deletePhoto(docId, fotoId) {
    if (!db || !docId || !fotoId) return false;
    try {
      await db
        .collection("documents")
        .doc(String(docId))
        .collection("photos")
        .doc(String(fotoId))
        .delete();

      console.log(`[Cloud.deletePhoto] Gelöscht: ${fotoId}`);
      return true;
    } catch (error) {
      console.error(`[Cloud.deletePhoto] Fehler beim Löschen von ${fotoId}:`, error.code || error.name, error.message);
      return false;
    }
  }

  /**
   * Speichert das Hauptdokument (ohne Base64-Bilddaten) und lädt vorhandene Fotos in die Subcollection
   */
  async function saveDocument(doc) {
    if (!db) {
      console.warn("[Cloud.saveDocument] Firestore ist nicht initialisiert.");
      return false;
    }
    if (!doc || !doc.id) {
      console.warn("[Cloud.saveDocument] Abgebrochen: doc oder doc.id fehlt.");
      return false;
    }

    try {
      const docId = String(doc.id);
      const rawFotos = Array.isArray(doc.fotos) ? doc.fotos : [];

      // Metadaten ohne Base64-String für das Hauptdokument extrahieren
      const fotosMeta = rawFotos.map(({ data, ...rest }) => ({
        ...rest,
        id: String(rest.id)
      }));

      const docPayload = {
        ...doc,
        id: docId,
        fotos: fotosMeta,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      await db.collection("documents").doc(docId).set(docPayload, { merge: true });

      // Alle Fotos mit vorhandenen Bilddaten separat in die Subcollection speichern
      const uploadPromises = rawFotos
        .filter((f) => f && f.id && f.data)
        .map((f) => savePhoto(docId, f));

      if (uploadPromises.length > 0) {
        await Promise.allSettled(uploadPromises);
      }

      return true;
    } catch (error) {
      console.error(`[Cloud.saveDocument] Fehler bei Dokument ${doc.id}:`, error.code || error.name, error.message);
      return false;
    }
  }

  /**
   * Lädt ein einzelnes Dokument inkl. aller zugehörigen Fotos aus der Subcollection
   */
  async function loadDocument(docId) {
    if (!db || !docId) return null;
    try {
      const docSnap = await db.collection("documents").doc(String(docId)).get();
      if (!docSnap.exists) return null;

      const docData = docSnap.data();
      const cloudFotos = await loadPhotos(docId);

      // Metadaten mit den geladenen Bilddaten verknüpfen
      docData.fotos = mergeFotosWithLocal(docData.fotos || [], cloudFotos);
      return docData;
    } catch (error) {
      console.error(`[Cloud.loadDocument] Fehler bei Dokument ${docId}:`, error.code || error.name, error.message);
      return null;
    }
  }

  /**
   * Löscht ein Dokument sowie alle zugehörigen Fotos in der Subcollection
   */
  async function deleteDocument(docId) {
    if (!db || !docId) return false;
    try {
      const idStr = String(docId);
      const fotos = await loadPhotos(idStr);
      await Promise.allSettled(fotos.map((f) => deletePhoto(idStr, f.id)));
      await db.collection("documents").doc(idStr).delete();
      return true;
    } catch (error) {
      console.error(`[Cloud.deleteDocument] Fehler bei Dokument ${docId}:`, error.code || error.name, error.message);
      return false;
    }
  }

  /**
   * Echtzeit-Abonnement für ein einzelnes Dokument (inkl. Schutz lokaler Bilddaten)
   */
  function subscribeDocument(docId, callback, getLocalFotos) {
    if (!db || !docId || typeof callback !== "function") return () => {};

    return db
      .collection("documents")
      .doc(String(docId))
      .onSnapshot(
        async (docSnap) => {
          if (!docSnap.exists) return;
          const remoteDoc = docSnap.data();
          const localFotos = typeof getLocalFotos === "function" ? getLocalFotos() : [];
          remoteDoc.fotos = mergeFotosWithLocal(remoteDoc.fotos || [], localFotos);
          callback(remoteDoc);
        },
        (error) => {
          console.error(`[Cloud.subscribeDocument] Fehler bei ${docId}:`, error.code || error.name, error.message);
        }
      );
  }

  return {
    init,
    compressImageForFirestore,
    mergeFotosWithLocal,
    savePhoto,
    loadPhotos,
    deletePhoto,
    saveDocument,
    loadDocument,
    deleteDocument,
    subscribeDocument,
    get isReady() {
      return isInitialized && db !== null;
    },
    get currentUser() {
      return currentUser;
    }
  };
})();

if (typeof window !== "undefined") {
  window.Cloud = Cloud;
}
