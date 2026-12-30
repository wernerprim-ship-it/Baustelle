/* ==========================================================================
   cloud.js – Firebase Cloud Firestore Synchronisation (v8 / Compat)
   Inkl. Auth-Guard (onAuthStateChanged), Warteschlange für Stammdaten sowie
   fetchReports() und fetchMasterData() zum Laden der Cloud-Daten (auch im
   Inkognitomodus / bei leerem lokalem Speicher).
   ========================================================================== */

window.Cloud = (function () {
    let db = null;
    let auth = null;
    let isInitialized = false;
    let currentUser = null;
    let authReadyResolve = null;
    let authReadyPromise = new Promise((resolve) => {
        authReadyResolve = resolve;
    });
    let pendingMasterData = null;

    // Collection-Namen in Firestore
    const REPORTS_COL = "reports";
    const MASTERDATA_COL = "masterdata";
    const MASTERDATA_DOC_ID = "global_master_data";

    /**
     * Initialisiert Firebase, Firestore und den Auth-Listener.
     */
    function initCloud() {
        try {
            if (typeof firebase === "undefined" || !firebase.firestore) {
                console.warn("Cloud: Firebase SDK ist nicht geladen.");
                updateStatusUI("offline");
                return false;
            }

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
            auth = typeof firebase.auth === "function" ? firebase.auth() : null;
            isInitialized = true;

            if (auth) {
                auth.onAuthStateChanged((user) => {
                    currentUser = user;
                    if (authReadyResolve) {
                        authReadyResolve(user);
                        authReadyResolve = null;
                    }

                    if (user) {
                        console.log("Cloud: Angemeldet als", user.email || user.uid);
                        updateStatusUI("online");

                        // Falls Stammdaten vor dem Login gespeichert wurden, jetzt nachholen
                        if (pendingMasterData) {
                            const dataToPush = pendingMasterData;
                            pendingMasterData = null;
                            pushMasterData(dataToPush);
                        }
                    } else {
                        console.log("Cloud: Kein Nutzer angemeldet.");
                        updateStatusUI("offline");
                    }
                });
            } else {
                // Fallback, falls firebase-auth.js nicht eingebunden ist
                if (authReadyResolve) {
                    authReadyResolve(null);
                    authReadyResolve = null;
                }
                updateStatusUI("online");
            }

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

    /**
     * Wartet, bis Firebase den Auth-Status nach dem Seitenladen geprüft hat.
     */
    async function waitForAuth() {
        if (!isInitialized) {
            initCloud();
        }
        await authReadyPromise;
        return currentUser;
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
     * Lädt alle Leistungsnachweise aus Firestore (z. B. nach Login oder im Inkognitomodus).
     */
    async function fetchReports() {
        const firestore = getDb();
        if (!firestore) return [];

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.fetchReports: Noch nicht eingeloggt – leeres Array.");
            return [];
        }

        try {
            updateStatusUI("syncing");
            const snap = await firestore.collection(REPORTS_COL).get();
            const reports = [];
            snap.forEach((doc) => {
                const data = doc.data() || {};
                if (!data.id) {
                    data.id = doc.id;
                }
                reports.push(data);
            });
            updateStatusUI("online");
            console.log(`Cloud.fetchReports: ${reports.length} Leistungsnachweise geladen.`);
            return reports;
        } catch (err) {
            console.error("Cloud.fetchReports Fehler:", err);
            updateStatusUI("error");
            return [];
        }
    }

    /**
     * Lädt die globalen Stammdaten aus Firestore.
     */
    async function fetchMasterData() {
        const firestore = getDb();
        if (!firestore) return null;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.fetchMasterData: Noch nicht eingeloggt – null.");
            return null;
        }

        try {
            updateStatusUI("syncing");
            const docSnap = await firestore
                .collection(MASTERDATA_COL)
                .doc(MASTERDATA_DOC_ID)
                .get();

            updateStatusUI("online");
            if (docSnap.exists) {
                console.log("Cloud.fetchMasterData: Stammdaten geladen.");
                return docSnap.data();
            } else {
                console.log("Cloud.fetchMasterData: Keine Stammdaten in der Cloud gefunden.");
                return null;
            }
        } catch (err) {
            console.error("Cloud.fetchMasterData Fehler:", err);
            updateStatusUI("error");
            return null;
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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushReport: Noch nicht eingeloggt – Abbruch.");
            return false;
        }

        try {
            updateStatusUI("syncing");
            const payload = Object.assign({}, report, {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedBy: user ? user.uid : "unknown"
            });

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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.deleteReport: Noch nicht eingeloggt – Abbruch.");
            return false;
        }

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
     * Speichert die Stammdaten (Mitarbeiter, LV-Positionen, etc.) erst nach Login.
     * Wird von ui.js / storage.js als Cloud.pushMasterData(masterData) aufgerufen.
     */
    async function pushMasterData(masterData) {
        const firestore = getDb();
        if (!firestore || !masterData) return false;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushMasterData: Noch nicht eingeloggt – Speicherung vorgemerkt.");
            pendingMasterData = masterData;
            return false;
        }

        try {
            updateStatusUI("syncing");
            const payload = Object.assign({}, masterData, {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedBy: user ? user.uid : "unknown"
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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.uploadSinglePhotoToCloud: Noch nicht eingeloggt – Abbruch.");
            return false;
        }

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
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                    updatedBy: user ? user.uid : "unknown"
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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushReportPhotos: Noch nicht eingeloggt – Abbruch.");
            return false;
        }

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
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                    updatedBy: user ? user.uid : "unknown"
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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.fetchReportPhotos: Noch nicht eingeloggt – leeres Array.");
            return [];
        }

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

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.deletePhotoFromCloud: Noch nicht eingeloggt – Abbruch.");
            return false;
        }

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

    // Öffentliche API (inkl. Abwärtskompatibilität)
    return {
        initCloud,
        getDb,
        waitForAuth,
        fetchReports,
        fetchMasterData,
        pushReport,
        deleteReport,
        pushMasterData,
        pushReportPhotos,
        fetchReportPhotos,
        // Aliase für ältere Aufrufe
        saveReportToCloud: pushReport,
        uploadSinglePhotoToCloud,
        fetchPhotosFromCloud: fetchReportPhotos,
        deletePhotoFromCloud
    };
})();
