/**
 * cloud.js - Cloud-Sync (Firebase Firestore) für Digitaler Leistungsnachweis
 * Schreinerei Edwin Felten
 *
 * Enthält:
 * - Zentrale Status-Anzeige für den User (Light-Mode)
 * - Verständliche deutsche Fehlermeldungen für Firebase-Fehlercodes
 * - Vorab-Größenprüfung (Schutz vor dem 1-MB-Limit von Cloud Firestore)
 * - try/catch-Absicherung für Speichern, Laden und Löschen
 *
 * Hinweis zur Firebase-Version:
 * Dieser Code nutzt die moderne Firebase v9+ Modular-API (setDoc, getDoc, deleteDoc, doc).
 * Falls in deinem Projekt noch die compat-API (v8) genutzt wird, passe die 3 markierten
 * Zeilen unten einfach auf `db.collection(COLLECTION_NAME).doc(docId)...` an.
 */

const CLOUD_COLLECTION = 'leistungsnachweise';
const MAX_DOC_SIZE_BYTES = 950_000; // Sicherheits-Puffer unterhalb des 1-MB-Firestore-Limits

/**
 * Zeigt eine sichtbare Status-Meldung für den Cloud-Sync an.
 * @param {string} message - Anzuzeigender Text
 * @param {'info'|'success'|'error'} type - Darstellungsart
 */
function setCloudStatus(message, type = 'info') {
  const el = document.getElementById('cloudStatus');
  if (!el) return;

  const styles = {
    info:    { bg: '#eef2ff', color: '#1e3a8a', border: '1px solid #c7d2fe' },
    success: { bg: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0' },
    error:   { bg: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' }
  };

  const s = styles[type] || styles.info;
  el.textContent = message;
  el.style.display = 'block';
  el.style.backgroundColor = s.bg;
  el.style.color = s.color;
  el.style.border = s.border;
}

/**
 * Übersetzt Firebase-Fehlercodes in klare deutsche Meldungen.
 * @param {any} err - Fehlerobjekt aus catch (err)
 * @returns {string}
 */
function formatFirebaseError(err) {
  const code = err?.code || '';
  const msg = err?.message || '';

  if (code === 'permission-denied') {
    return 'Keine Berechtigung (permission-denied). Bitte prüfen, ob du angemeldet bist und die Firestore-Regeln stimmen.';
  }
  if (code === 'unavailable' || code === 'network-request-failed') {
    return 'Keine Verbindung zur Cloud. Daten bleiben vorerst lokal gespeichert.';
  }
  if (code === 'invalid-argument' && msg.includes('maximum allowed size')) {
    return 'Datensatz zu groß (über 1 MB). Bitte weniger oder stärker komprimierte Fotos anhängen.';
  }
  if (code === 'unauthenticated') {
    return 'Sitzung abgelaufen oder nicht angemeldet. Bitte erneut anmelden.';
  }
  if (code === 'not-found') {
    return 'Der angeforderte Datensatz wurde in der Cloud nicht gefunden.';
  }
  return `Sync-Fehler: ${msg || 'Unbekannter Fehler'}`;
}

/**
 * Prüft vor dem Upload die ungefähre Dokumentgröße in Bytes.
 * @param {object} data
 * @returns {number}
 */
function getApproxDocSizeBytes(data) {
  return new Blob([JSON.stringify(data)]).size;
}

/**
 * Speichert einen Leistungsnachweis in Cloud Firestore.
 * @param {string} docId - Eindeutige Dokument-ID
 * @param {object} data - Zu speichernde Daten
 * @returns {Promise<boolean>} true bei Erfolg, false bei Fehler
 */
async function saveToCloud(docId, data) {
  setCloudStatus('Speichere in der Cloud...', 'info');

  try {
    if (!docId) {
      throw new Error('Keine Dokument-ID (docId) übergeben.');
    }

    // 1. Auth-Prüfung (falls Firebase Auth verwendet wird)
    if (typeof auth !== 'undefined' && auth && !auth.currentUser) {
      throw { code: 'unauthenticated', message: 'Nicht angemeldet' };
    }

    // 2. Größen-Check vor dem Upload (Schutz vor dem 1-MB-Limit)
    const sizeBytes = getApproxDocSizeBytes(data);
    if (sizeBytes > MAX_DOC_SIZE_BYTES) {
      throw {
        code: 'invalid-argument',
        message: `Document exceeds the maximum allowed size (lokal erkannt: ${Math.round(sizeBytes / 1024)} KB)`
      };
    }

    // 3. Metadaten ergänzen
    const payload = {
      ...data,
      updatedAt: new Date().toISOString()
    };

    // 4. Eigentlicher Firestore-Write (v9+ Modular-API)
    // Für v8/compat ersetzen durch:
    // await db.collection(CLOUD_COLLECTION).doc(docId).set(payload, { merge: true });
    await setDoc(doc(db, CLOUD_COLLECTION, docId), payload, { merge: true });

    const jetzt = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    setCloudStatus(`In Cloud gespeichert (${jetzt} Uhr)`, 'success');
    return true;

  } catch (err) {
    console.error('[Cloud-Sync Save Error]', err);
    setCloudStatus(formatFirebaseError(err), 'error');
    return false;
  }
}

/**
 * Lädt einen Leistungsnachweis aus Cloud Firestore.
 * @param {string} docId - Eindeutige Dokument-ID
 * @returns {Promise<object|null>} Dokumentdaten oder null
 */
async function loadFromCloud(docId) {
  setCloudStatus('Lade Daten aus der Cloud...', 'info');

  try {
    if (!docId) {
      throw new Error('Keine Dokument-ID (docId) übergeben.');
    }

    if (typeof auth !== 'undefined' && auth && !auth.currentUser) {
      throw { code: 'unauthenticated', message: 'Nicht angemeldet' };
    }

    // Für v8/compat ersetzen durch:
    // const snap = await db.collection(CLOUD_COLLECTION).doc(docId).get();
    // const exists = typeof snap.exists === 'function' ? snap.exists() : snap.exists;
    const snap = await getDoc(doc(db, CLOUD_COLLECTION, docId));

    if (!snap.exists()) {
      setCloudStatus('Noch keine Cloud-Daten vorhanden.', 'info');
      return null;
    }

    setCloudStatus('Cloud-Daten aktuell.', 'success');
    return snap.data();

  } catch (err) {
    console.error('[Cloud-Sync Load Error]', err);
    setCloudStatus(formatFirebaseError(err), 'error');
    return null;
  }
}

/**
 * Löscht einen Leistungsnachweis aus Cloud Firestore.
 * @param {string} docId - Eindeutige Dokument-ID
 * @returns {Promise<boolean>} true bei Erfolg, false bei Fehler
 */
async function deleteFromCloud(docId) {
  setCloudStatus('Lösche Eintrag in der Cloud...', 'info');

  try {
    if (!docId) {
      throw new Error('Keine Dokument-ID (docId) übergeben.');
    }

    if (typeof auth !== 'undefined' && auth && !auth.currentUser) {
      throw { code: 'unauthenticated', message: 'Nicht angemeldet' };
    }

    // Für v8/compat ersetzen durch:
    // await db.collection(CLOUD_COLLECTION).doc(docId).delete();
    await deleteDoc(doc(db, CLOUD_COLLECTION, docId));

    setCloudStatus('Eintrag aus der Cloud gelöscht.', 'success');
    return true;

  } catch (err) {
    console.error('[Cloud-Sync Delete Error]', err);
    setCloudStatus(formatFirebaseError(err), 'error');
    return false;
  }
}
