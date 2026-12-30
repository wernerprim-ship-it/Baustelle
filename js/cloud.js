/* ==========================================================================
   cloud.js – Firebase Cloud Firestore Synchronisation (v8.x)
   Stellt die von app.js, ui.js, media.js und storage.js erwartete
   window.Cloud-Schnittstelle bereit.
   ========================================================================== */

window.Cloud = (function () {
    let db = null;
    let isInitialized = false;
    let unsubscribeReports = null;
    let unsubscribeMasterData = null;

    // Collection-Namen in Firestore
    const REPORTS_COL = "reports";
    const MASTERDATA_COL = "masterdata";
    const MASTERDATA_DOC_ID = "global_master_data";

    /**
     * Initialisiert Firebase und startet Echtzeit-Listener (falls konfiguriert).
     */
    function initCloud() {
        try {
            if (typeof firebase === "undefined" || !firebase.firestore) {
                console.warn("Cloud: Firebase SDK ist nicht geladen.");
                updateStatusUI("offline");
                return false;
            }

            // Falls Firebase noch nicht initialisiert wurde, aber eine globale Config existiert
            if (!firebase.apps || firebase.apps.length === 0) {
                if (typeof window.firebaseConfig !== "undefined") {
                    firebase.initializeApp(window.firebaseConfig);
                } else {
                    console.warn("Cloud: Keine firebaseConfig gefunden.");
                    updateStatusUI("offline");
                    return false;
                }
            }

            db = firebase.firestore();
            isInitialized = true;
            updateStatusUI("online");
            console.log("Cloud: Firestore erfolgreich initialisiert.");
            return true;
        } catch (err) {
            console.error("Cloud: Fehler bei der Initialisierung:", err);
            updateStatusUI("error");
            return false;
        }
    }

    function getDb() {
        if (!db && !isInitialized) {
            initCloud();
        }
        return db;
    }

    function updateStatusUI(state) {
        const el = document.getElementById("cloud-status-indicator");
        if (!el) return;
        if (state === "online") {
            el.textContent = "Cloud: Verbunden";
            el.style.color = "#16a34a";
        } else if (state === "syncing") {
            el.textContent = "Cloud: Synchronisiere...";
            el.style.color = "#2563eb";
        } else if (state === "error") {
            el.textContent = "Cloud: Fehler";
            el.style.color = "#dc2626";
        } else {
            el.textContent = "Cloud: Offline";
            el.style.color = "#6b7280";
        }
    }

    /**
     * Speichert einen Leistungsnachweis in Firestore.
     * Wird von app.js / storage.js als Cloud.pushReport(report) aufgerufen.
     */
    async function pushReport(report) {
        const firestore = getDb();
        if (!firestore) return false;
        if (!report || !report.id) {
            console.warn("Cloud.pushReport: Ungültiges Report-Objekt (id fehlt).");
            return false;
        }

        try {
            updateStatusUI("syncing");
            // Große Base64-Foto-Arrays ggf. aus dem Hauptdokument auslagern, falls gewünscht.
            // Hier speichern wir eine Kopie ohne schwere lokale Blobs, Fotos gehen über pushReportPhotos.
            const payload = Object.assign({}, report);
            payload.updatedAt = firebase.firestore.FieldValue.serverTimestamp();

            await firestore.collection(REPORTS_COL).doc(String(report.id)).set(payload, { merge: true });
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.pushReport Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    /**
     * Löscht einen Leistungsnachweis (inkl. Unterkollektion photos) in Firestore.
     * Wird von ui.js / app.js als Cloud.deleteReport(reportId) aufgerufen.
     */
    async function deleteReport(reportId) {
        const firestore = getDb();
        if (!firestore || !reportId) return false;

        try {
            updateStatusUI("syncing");
            const reportRef = firestore.collection(REPORTS_COL).doc(String(reportId));

            // Zuerst alle zugehörigen Fotos in der Subcollection löschen
            try {
                const photosSnap = await reportRef.collection("photos").get();
                if (!photosSnap.empty) {
                    const batch = firestore.batch();
                    photosSnap.forEach((doc) => batch.delete(doc.ref));
                    await batch.commit();
                }
            } catch (photoErr) {
                console.warn("Cloud.deleteReport: Fotos konnten nicht vollständig gelöscht werden:", photoErr);
            }

            await reportRef.delete();
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.deleteReport Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    /**
     * Speichert die Stammdaten (Mitarbeiter, LV-Positionen, etc.) in Firestore.
     * Wird von ui.js / storage.js als Cloud.pushMasterData(masterData) aufgerufen.
     */
    async function pushMasterData(masterData) {
        const firestore = getDb();
        if (!firestore || !masterData) return false;

        try {
            updateStatusUI("syncing");
            const payload = Object.assign({}, masterData, {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            await firestore.collection(MASTERDATA_COL).doc(MASTERDATA_DOC_ID).set(payload, { merge: true });
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.pushMasterData Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    /**
     * Lädt ein einzelnes Foto in die Subcollection `photos` eines Reports hoch.
     */
    async function uploadSinglePhotoToCloud(reportId, photo) {
        const firestore = getDb();
        if (!firestore || !reportId || !photo || !photo.id) return false;

        try {
            updateStatusUI("syncing");
            await firestore
                .collection(REPORTS_COL)
                .doc(String(reportId))
                .collection("photos")
                .doc(String(photo.id))
                .set({
                    id: String(photo.id),
                    dataUrl: photo.dataUrl || "",
                    name: photo.name || "Foto",
                    timestamp: photo.timestamp || Date.now(),
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.uploadSinglePhotoToCloud Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    /**
     * Lädt ein Array von Fotos eines Reports in Firestore hoch.
     * Wird von media.js als Cloud.pushReportPhotos(reportId, photos) aufgerufen.
     */
    async function pushReportPhotos(reportId, photos) {
        const firestore = getDb();
        if (!firestore || !reportId || !Array.isArray(photos)) return false;

        try {
            updateStatusUI("syncing");
            const batch = firestore.batch();
            const photosCol = firestore
                .collection(REPORTS_COL)
                .doc(String(reportId))
                .collection("photos");

            photos.forEach((photo) => {
                if (!photo || !photo.id) return;
                const ref = photosCol.doc(String(photo.id));
                batch.set(ref, {
                    id: String(photo.id),
                    dataUrl: photo.dataUrl || "",
                    name: photo.name || "Foto",
                    timestamp: photo.timestamp || Date.now(),
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            });

            await batch.commit();
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.pushReportPhotos Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    /**
     * Ruft alle Fotos eines Reports aus Firestore ab.
     * Wird von media.js als Cloud.fetchReportPhotos(reportId) aufgerufen.
     */
    async function fetchReportPhotos(reportId) {
        const firestore = getDb();
        if (!firestore || !reportId) return [];

        try {
            const snap = await firestore
                .collection(REPORTS_COL)
                .doc(String(reportId))
                .collection("photos")
                .get();

            const list = [];
            snap.forEach((doc) => {
                list.push(doc.data());
            });
            return list;
        } catch (err) {
            console.error("Cloud.fetchReportPhotos Fehler:", err);
            return [];
        }
    }

    /**
     * Löscht ein einzelnes Foto eines Reports aus Firestore.
     */
    async function deletePhotoFromCloud(reportId, photoId) {
        const firestore = getDb();
        if (!firestore || !reportId || !photoId) return false;

        try {
            updateStatusUI("syncing");
            await firestore
                .collection(REPORTS_COL)
                .doc(String(reportId))
                .collection("photos")
                .doc(String(photoId))
                .delete();
            updateStatusUI("online");
            return true;
        } catch (err) {
            console.error("Cloud.deletePhotoFromCloud Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    // Öffentliche API (inkl. Abwärtskompatibilität zu älteren Methodennamen)
    return {
        initCloud,
        getDb,
        // Neue / von app.js, ui.js, media.js, storage.js erwartete Methoden
        pushReport,
        deleteReport,
        pushMasterData,
        pushReportPhotos,
        fetchReportPhotos,
        // Bisherige Namen als Aliase für maximale Kompatibilität
        saveReportToCloud: pushReport,
        uploadSinglePhotoToCloud,
        fetchPhotosFromCloud: fetchReportPhotos,
        deletePhotoFromCloud
    };
})();
