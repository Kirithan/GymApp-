import type { StoredDoc } from './types';

/** Stockage persistant des documents. IndexedDB si possible, sinon mémoire + localStorage. */
export interface Backend {
  loadAll(): Promise<StoredDoc[]>;
  putMany(docs: StoredDoc[]): Promise<void>;
  clear(): Promise<void>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
}

const DB_NAME = 'fonte';
const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function openIdbBackend(): Promise<Backend> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('IndexedDB bloquée'));
  });

  return {
    async loadAll() {
      const tx = db.transaction('docs', 'readonly');
      return req(tx.objectStore('docs').getAll()) as Promise<StoredDoc[]>;
    },
    async putMany(docs) {
      if (!docs.length) return;
      const tx = db.transaction('docs', 'readwrite');
      const s = tx.objectStore('docs');
      for (const d of docs) s.put(d);
      await txDone(tx);
    },
    async clear() {
      const tx = db.transaction(['docs', 'meta'], 'readwrite');
      tx.objectStore('docs').clear();
      tx.objectStore('meta').clear();
      await txDone(tx);
    },
    async getMeta<T>(key: string) {
      const tx = db.transaction('meta', 'readonly');
      return req(tx.objectStore('meta').get(key)) as Promise<T | undefined>;
    },
    async setMeta(key, value) {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put(value, key);
      await txDone(tx);
    }
  };
}

/** Repli (navigation privée, tests) : tout en mémoire, recopié dans localStorage si disponible. */
export function memoryBackend(persistKey: string | null = 'fonte:fallback'): Backend {
  let docs = new Map<string, StoredDoc>();
  let meta: Record<string, unknown> = {};
  const ls = (() => {
    try {
      return persistKey && typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  })();
  if (ls && persistKey) {
    try {
      const raw = JSON.parse(ls.getItem(persistKey) || 'null');
      if (raw) {
        docs = new Map((raw.docs as StoredDoc[]).map((d) => [d.key, d]));
        meta = raw.meta || {};
      }
    } catch {
      /* données corrompues : on repart de zéro */
    }
  }
  const save = () => {
    if (!ls || !persistKey) return;
    try {
      ls.setItem(persistKey, JSON.stringify({ docs: [...docs.values()], meta }));
    } catch {
      /* quota */
    }
  };
  return {
    async loadAll() {
      return [...docs.values()].map((d) => structuredClone(d));
    },
    async putMany(list) {
      for (const d of list) docs.set(d.key, structuredClone(d));
      save();
    },
    async clear() {
      docs.clear();
      meta = {};
      save();
    },
    async getMeta<T>(key: string) {
      return meta[key] as T | undefined;
    },
    async setMeta(key, value) {
      meta[key] = value;
      save();
    }
  };
}

export async function openBackend(): Promise<Backend> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no idb');
    return await openIdbBackend();
  } catch {
    return memoryBackend();
  }
}
