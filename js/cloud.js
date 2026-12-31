/**
 * cloud.js – Firebase Compat SDK / Firestore-Anbindung
 * Digitaler Leistungsnachweis – Schreinerei Edwin Felten
 *
 * Enthält:
 * - Explizite Registrierung an window.Cloud (damit ui.js, storage.js & app.js sie finden)
 * - Automatische Initialisierung (erkennt firebaseConfig & FIREBASE_CONFIG)
 * - Automatischer anonymer Login (signInAnonymously), falls kein Nutzer angemeldet ist
 * - Korrigiertes waitForAuth() / onAuthStateChanged() ohne Race Condition beim Abruf
 * - Saubere Unterstützung für report.fotos (deutsch) UND report.photos (englisch)
 * - Neue Methode pushReportPhotos(reportId, fotos) für sofortigen Foto-Upload aus ui.js
 * - Robuste Retry-Warteschlange (pendingMasterData) mit Deep-Clone
 */

const Cloud = (function () {
    const REPORTS_COL = "reports";
    const PHOTOS_SUBCOL = "photos";
    const MASTERDATA_COL = "masterdata";
    const MASTERDATA_DOC_ID = "global_master_data";

    let app = null;
    let db = null;
    let auth = null;
    let currentUser = null;
    let authReadyPromise = null;
    let authReadyResolve = null;

    // Vorgemerkte Stammdaten (Deep-Clone) für Retry nach Login / Netzwerkfehler
    let pendingMasterData = null;

    function getDb() {
        if (db) return db;
        if (typeof firebase !== "undefined" && firebase.apps && firebase.apps.length > 0) {
            db = firebase.firestore();
            return db;
        }
        return null;
    }

    function updateStatusUI(status) {
        const el = document.getElementById("cloud-status") || document.getElementById("syncStatus");
        if (!el) return;
        const labels = {
            online: "Cloud verbunden",
            syncing: "Synchronisiere…",
            offline: "Offline / Nicht angemeldet",
            error: "Sync-Fehler"
        };
        el.dataset.status = status;
        if (el.tagName === "SPAN" || el.tagName === "DIV") {
            el.title = labels[status] || status;
        }
    }

    function waitForAuth(timeoutMs = 8000) {
        if (!auth) return Promise.resolve(null);
        if (currentUser) return Promise.resolve(currentUser);

        if (!authReadyPromise) {
            authReadyPromise = new Promise((resolve) => {
                authReadyResolve = resolve;
                setTimeout(() => {
                    if (authReadyResolve) {
                        const r = authReadyResolve;
                        authReadyResolve = null;
                        r(auth.currentUser || null);
                    }
                }, timeoutMs);
            });
        }
        return authReadyPromise;
    }

    function initCloud(config) {
        if (typeof firebase === "undefined") {
            console.warn("Cloud: Firebase SDK nicht geladen.");
            updateStatusUI("offline");
            return false;
        }

        const fbConfig =
            config ||
            (typeof firebaseConfig !== "undefined" ? firebaseConfig : null) ||
            (typeof FIREBASE_CONFIG !== "undefined" ? FIREBASE_CONFIG : null);

        if (!fbConfig || !fbConfig.projectId) {
            console.warn("Cloud: Keine gültige Firebase-Konfiguration gefunden.");
            updateStatusUI("offline");
            return false;
        }

        try {
            app = firebase.apps.length ? firebase.app() : firebase.initializeApp(fbConfig);
            db = firebase.firestore();
            auth = typeof firebase.auth === "function" ? firebase.auth() : null;
        } catch (err) {
            console.error("Cloud: Initialisierung fehlgeschlagen:", err);
            updateStatusUI("error");
            return false;
        }

        if (auth) {
            auth.onAuthStateChanged(async (user) => {
                currentUser = user;

                if (user) {
                    // ERST auflösen, wenn ein echter oder anonymer Nutzer angemeldet ist!
                    if (authReadyResolve) {
                        authReadyResolve(user);
                        authReadyResolve = null;
                    }

                    console.log("Cloud: Angemeldet als", user.email || user.uid);
                    updateStatusUI("online");

                    // Vorgemerkte Stammdaten sauber nachsenden
                    if (pendingMasterData) {
                        const dataToPush = pendingMasterData;
                        const ok = await pushMasterData(dataToPush);
                        if (ok && pendingMasterData === dataToPush) {
                            pendingMasterData = null;
                            console.log("Cloud: Vorgemerkte Stammdaten erfolgreich nachgesendet.");
                        }
                    }
                } else {
                    console.log("Cloud: Kein Nutzer angemeldet – versuche anonymen Login...");
                    updateStatusUI("offline");
                    auth.signInAnonymously().catch((err) => {
                        console.error("Cloud: Anonymer Login fehlgeschlagen:", err);
                        // Nur im Fehlerfall mit null auflösen, damit waitForAuth nicht hängt
                        if (authReadyResolve) {
                            authReadyResolve(null);
                            authReadyResolve = null;
                        }
                    });
                }
            });
        }

        return true;
    }

    async function fetchReports() {
        const firestore = getDb();
        if (!firestore) return [];

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.fetchReports: Nicht angemeldet.");
            return [];
        }

        try {
            updateStatusUI("syncing");
            const snapshot = await firestore.collection(REPORTS_COL).get();
            const reports = [];
            snapshot.forEach((doc) => {
                const data = doc.data();
                if (!data.id) data.id = doc.id;
                reports.push(data);
            });
            console.log(`Cloud.fetchReports OK: ${reports.length} Berichte geladen.`);
            updateStatusUI("online");
            return reports;
        } catch (err) {
            console.error("Cloud.fetchReports Fehler:", err);
            updateStatusUI("error");
            return [];
        }
    }

    async function fetchReportPhotos(reportId) {
        const firestore = getDb();
        if (!firestore || !reportId) return [];

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) return [];

        try {
            const snap = await firestore
                .collection(REPORTS_COL)
                .doc(reportId)
                .collection(PHOTOS_SUBCOL)
                .get();
            const photos = [];
            snap.forEach((doc) => photos.push(Object.assign({ id: doc.id }, doc.data())));
            return photos;
        } catch (err) {
            console.error("Cloud.fetchReportPhotos Fehler:", err);
            return [];
        }
    }

    /**
     * Lädt alle Fotos eines Berichts in die Subcollection reports/{reportId}/photos
     * und räumt dort gelöschte Fotos wieder auf.
     */
    async function pushReportPhotos(reportId, fotos) {
        const firestore = getDb();
        if (!firestore || !reportId || !Array.isArray(fotos)) return [];

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushReportPhotos: Nicht angemeldet.");
            return [];
        }

        try {
            const reportRef = firestore.collection(REPORTS_COL).doc(reportId);
            const photosCol = reportRef.collection(PHOTOS_SUBCOL);
            const existingSnap = await photosCol.get();
            const activePhotoIds = new Set();
            const syncedIds = [];

            for (const photo of fotos) {
                if (!photo || !photo.id) continue;
                activePhotoIds.add(photo.id);
                if (!photo.dataUrl) continue;

                await photosCol.doc(photo.id).set(
                    {
                        id: photo.id,
                        dataUrl: photo.dataUrl,
                        tag: photo.tag || "",
                        caption: photo.caption || "",
                        timestamp: photo.timestamp || "",
                        gpsText: photo.gpsText || "",
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    },
                    { merge: true }
                );
                syncedIds.push(photo.id);
            }

            // Gelöschte Fotos aus der Subcollection entfernen
            const deletePromises = [];
            existingSnap.forEach((doc) => {
                if (!activePhotoIds.has(doc.id)) {
                    deletePromises.push(photosCol.doc(doc.id).delete());
                }
            });
            if (deletePromises.length > 0) {
                await Promise.all(deletePromises);
            }

            return syncedIds;
        } catch (err) {
            console.error("Cloud.pushReportPhotos Fehler:", err);
            return [];
        }
    }

    async function pushReport(report) {
        const firestore = getDb();
        if (!firestore || !report || !report.id) return false;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushReport: Nicht angemeldet – Speicherung abgebrochen.");
            return false;
        }

        try {
            updateStatusUI("syncing");

            // Fotos sowohl aus report.fotos (deutsch, ui.js) als auch report.photos auslesen
            const photos = Array.isArray(report.fotos)
                ? report.fotos
                : (Array.isArray(report.photos) ? report.photos : []);

            const reportData = JSON.parse(JSON.stringify(report));
            delete reportData.fotos;
            delete reportData.photos;

            reportData.photoCount = photos.length;
            reportData.cloudPhotoCount = photos.length;
            reportData.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
            reportData.updatedBy = user ? user.uid : "unknown";

            const reportRef = firestore.collection(REPORTS_COL).doc(report.id);
            await reportRef.set(reportData, { merge: true });

            // Fotos in die Subcollection hochladen & gelöschte aufräumen
            await pushReportPhotos(report.id, photos);

            updateStatusUI("online");
            console.log("Cloud.pushReport OK:", report.id, "| Fotos:", photos.length);
            return true;
        } catch (err) {
            console.error("Cloud.pushReport Fehler:", err);
            updateStatusUI("error");
            return false;
        }
    }

    async function deleteReport(reportId) {
        const firestore = getDb();
        if (!firestore || !reportId) return false;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) return false;

        try {
            updateStatusUI("syncing");
            const reportRef = firestore.collection(REPORTS_COL).doc(reportId);
            const photosSnap = await reportRef.collection(PHOTOS_SUBCOL).get();
            const deletions = [];
            photosSnap.forEach((doc) => deletions.push(doc.ref.delete()));
            if (deletions.length > 0) {
                await Promise.all(deletions);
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

    async function fetchMasterData() {
        const firestore = getDb();
        if (!firestore) return null;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.fetchMasterData: Nicht angemeldet.");
            return null;
        }

        try {
            updateStatusUI("syncing");
            const doc = await firestore
                .collection(MASTERDATA_COL)
                .doc(MASTERDATA_DOC_ID)
                .get();
            updateStatusUI("online");
            return doc.exists ? doc.data() : null;
        } catch (err) {
            console.error("Cloud.fetchMasterData Fehler:", err);
            updateStatusUI("error");
            return null;
        }
    }

    async function pushMasterData(masterData) {
        const firestore = getDb();
        if (!firestore || !masterData) return false;

        const user = auth ? await waitForAuth() : null;
        if (auth && !user) {
            console.warn("Cloud.pushMasterData: Noch nicht eingeloggt – Speicherung vorgemerkt.");
            pendingMasterData = JSON.parse(JSON.stringify(masterData));
            return false;
        }

        try {
            updateStatusUI("syncing");
            const payload = Object.assign({}, JSON.parse(JSON.stringify(masterData)), {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedBy: user ? user.uid : "unknown"
            });

            await firestore
                .collection(MASTERDATA_COL)
                .doc(MASTERDATA_DOC_ID)
                .set(payload, { merge: true });

            updateStatusUI("online");
            console.log("Cloud.pushMasterData OK");
            return true;
        } catch (err) {
            console.error("Cloud.pushMasterData Fehler – erneut vorgemerkt:", err);
            pendingMasterData = JSON.parse(JSON.stringify(masterData));
            updateStatusUI("error");
            return false;
        }
    }

    return {
        initCloud,
        waitForAuth,
        fetchReports,
        fetchReportPhotos,
        pushReportPhotos,
        pushReport,
        deleteReport,
        fetchMasterData,
        pushMasterData,
        getCurrentUser: () => currentUser,
        hasPendingMasterData: () => Boolean(pendingMasterData)
    };
})();

// WICHTIG: Explizit an window hängen, damit ui.js, storage.js & app.js window.Cloud finden
if (typeof window !== "undefined") {
    window.Cloud = Cloud;
}

// Automatische Initialisierung beim Laden von cloud.js
if (typeof Cloud !== "undefined" && typeof Cloud.initCloud === "function") {
    Cloud.initCloud();
}
