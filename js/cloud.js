/**
 * cloud.js – Firebase Cloud Firestore Synchronisation & Kompatibilitäts-Bridge
 * Projekt: Digitaler Leistungsnachweis (Schreinerei Edwin Felten)
 *
 * Unterstützt sowohl die bisherige Schnittstelle `window.Cloud`
 * als auch die von app.js, ui.js, media.js und storage.js erwartete
 * Schnittstelle `window.StundenzettelCloud` inkl. automatischem Mapping
 * zwischen `dataUrl` und `data` bei Foto-Objekten.
 */

(function () {
  "use strict";

  const COLLECTIONS = {
    REPORTS: "reports",
    PHOTOS: "photos",
    MASTER_DATA: "masterData"
  };

  /**
   * Liefert die aktive Firestore-Instanz (Compat- oder Modular-Fallback).
   */
  function getDb() {
    if (window.db) return window.db;
    if (window.firestoreDb) return window.firestoreDb;
    if (typeof firebase !== "undefined" && typeof firebase.firestore === "function") {
      return firebase.firestore();
    }
    return null;
  }

  /**
   * Normalisiert ein Foto-Objekt für die Cloud-Speicherung (erwartet `data`).
   */
  function mapPhotoToCloud(photo) {
    if (!photo) return null;
    const rawData = photo.data || photo.dataUrl || "";
    return {
      ...photo,
      data: rawData,
      dataUrl: rawData
    };
  }

  /**
   * Normalisiert ein Foto-Objekt nach dem Laden aus der Cloud (für App: `dataUrl`).
   */
  function mapPhotoFromCloud(photo) {
    if (!photo) return null;
    const rawData = photo.dataUrl || photo.data || "";
    return {
      ...photo,
      dataUrl: rawData,
      data: rawData
    };
  }

  /**
   * Basis-Implementierung: window.Cloud
   * Bewahrt bestehende Methoden wie saveDocument, deleteDocument, savePhoto, loadPhotos.
   */
  const existingCloud = window.Cloud || {};

  window.Cloud = {
    ...existingCloud,

    isAvailable() {
      return Boolean(getDb());
    },

    async saveDocument(docData, collectionName = COLLECTIONS.REPORTS) {
      if (typeof existingCloud.saveDocument === "function") {
        return await existingCloud.saveDocument(docData, collectionName);
      }
      const db = getDb();
      if (!db) {
        console.warn("cloud.js: Keine Firestore-Instanz verfügbar (Offline-Modus).");
        return null;
      }
      if (!docData || !docData.id) {
        throw new Error("saveDocument: Dokument benötigt eine gültige ID.");
      }
      const payload = {
        ...docData,
        updatedAt: new Date().toISOString()
      };
      await db.collection(collectionName).doc(String(docData.id)).set(payload, { merge: true });
      return payload;
    },

    async deleteDocument(docId, collectionName = COLLECTIONS.REPORTS) {
      if (typeof existingCloud.deleteDocument === "function") {
        return await existingCloud.deleteDocument(docId, collectionName);
      }
      const db = getDb();
      if (!db) {
        console.warn("cloud.js: Keine Firestore-Instanz verfügbar (Offline-Modus).");
        return null;
      }
      if (!docId) return null;
      await db.collection(collectionName).doc(String(docId)).delete();
      return true;
    },

    async savePhoto(reportId, photoObj) {
      if (typeof existingCloud.savePhoto === "function") {
        return await existingCloud.savePhoto(reportId, mapPhotoToCloud(photoObj));
      }
      const db = getDb();
      if (!db) {
        console.warn("cloud.js: Keine Firestore-Instanz verfügbar (Offline-Modus).");
        return null;
      }
      if (!reportId || !photoObj) return null;
      const mapped = mapPhotoToCloud(photoObj);
      if (!mapped || !mapped.data) return null;

      const photoId = String(mapped.id || `${reportId}_${Date.now()}`);
      const payload = {
        ...mapped,
        id: photoId,
        reportId: String(reportId),
        updatedAt: new Date().toISOString()
      };
      await db
        .collection(COLLECTIONS.REPORTS)
        .doc(String(reportId))
        .collection(COLLECTIONS.PHOTOS)
        .doc(photoId)
        .set(payload, { merge: true });
      return payload;
    },

    async loadPhotos(reportId) {
      if (typeof existingCloud.loadPhotos === "function") {
        const res = await existingCloud.loadPhotos(reportId);
        return Array.isArray(res) ? res.map(mapPhotoFromCloud).filter(Boolean) : [];
      }
      const db = getDb();
      if (!db || !reportId) return [];

      const snapshot = await db
        .collection(COLLECTIONS.REPORTS)
        .doc(String(reportId))
        .collection(COLLECTIONS.PHOTOS)
        .get();

      const photos = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        if (data) {
          photos.push(mapPhotoFromCloud({ id: doc.id, ...data }));
        }
      });
      return photos;
    },

    async saveMasterData(data) {
      if (typeof existingCloud.saveMasterData === "function") {
        return await existingCloud.saveMasterData(data);
      }
      return await this.saveDocument({ id: "masterData", ...data }, COLLECTIONS.MASTER_DATA);
    }
  };

  /**
   * Erwartete Schnittstelle für app.js, ui.js, media.js und storage.js:
   * window.StundenzettelCloud
   */
  window.StundenzettelCloud = {
    isAvailable() {
      return window.Cloud.isAvailable();
    },

    async pushReport(report) {
      if (!report) return null;
      return await window.Cloud.saveDocument(report, COLLECTIONS.REPORTS);
    },

    async deleteReport(reportId) {
      if (!reportId) return null;
      return await window.Cloud.deleteDocument(reportId, COLLECTIONS.REPORTS);
    },

    async pushReportPhotos(reportId, photos) {
      if (!reportId || !Array.isArray(photos)) return [];
      const results = [];
      for (const foto of photos) {
        const mapped = mapPhotoToCloud(foto);
        if (mapped && mapped.data) {
          const saved = await window.Cloud.savePhoto(reportId, mapped);
          if (saved) results.push(mapPhotoFromCloud(saved));
        }
      }
      return results;
    },

    async fetchReportPhotos(reportId) {
      if (!reportId) return [];
      const photos = await window.Cloud.loadPhotos(reportId);
      if (!Array.isArray(photos)) return [];
      return photos.map(mapPhotoFromCloud).filter(Boolean);
    },

    async pushMasterData(data) {
      if (!data) return null;
      return await window.Cloud.saveMasterData(data);
    }
  };
})();
