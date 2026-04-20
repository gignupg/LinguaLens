const STORE_NAME = 'translations';

function buildKey({ videoId, captionIdx, startChar, endChar, mode, targetLang }) {
  return `${videoId}::${captionIdx}::${startChar}-${endChar}::${mode}::${targetLang}`;
}

export class TranslationCache {
  constructor({ schemaVersion }) {
    if (!schemaVersion) throw new Error('TranslationCache requires a schemaVersion');
    this.dbName = `lingualens-cache-${schemaVersion}`;
    this._dbPromise = null;
  }

  _openDb() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._dbPromise;
  }

  async get(key) {
    const db = await this._openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(buildKey(key));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async put(key, value) {
    const db = await this._openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, buildKey(key));
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}
