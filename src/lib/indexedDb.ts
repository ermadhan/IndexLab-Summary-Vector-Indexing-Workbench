import type { IndexedDocument } from '../types/indexing';

const DB_NAME = 'indexlab_workbench_db';
const DB_VERSION = 1;
const STORE_NAME = 'indexed_documents';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('collectionName', 'collectionName', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function saveDocumentToIndexedDb(doc: IndexedDocument): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(doc);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to persist document to IndexedDB.'));
    };
  });
}

export async function loadDocumentsFromIndexedDb(): Promise<IndexedDocument[]> {
  try {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        db.close();
        const docs = (request.result as IndexedDocument[]) || [];
        docs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
        resolve(docs);
      };
      request.onerror = () => {
        db.close();
        reject(request.error ?? new Error('Failed to load documents from IndexedDB.'));
      };
    });
  } catch {
    return [];
  }
}

export async function deleteDocumentFromIndexedDb(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete document from IndexedDB.'));
    };
  });
}

export function triggerJsonDownload(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function triggerTextDownload(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function validateImportedBundle(raw: unknown): IndexedDocument[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid JSON bundle: expected an object or array.');
  }
  const obj = raw as Record<string, unknown>;
  const candidates: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(obj.documents)
      ? obj.documents
      : obj.id && obj.fileName && obj.vectorRecords
        ? [obj]
        : [];

  if (candidates.length === 0) {
    throw new Error('No valid indexed documents found in the imported JSON file.');
  }

  return candidates.map((item, idx) => {
    const doc = item as Partial<IndexedDocument>;
    if (!doc.id || !doc.fileName || !doc.summaryIndex || !Array.isArray(doc.vectorRecords)) {
      throw new Error(`Document entry #${idx + 1} is missing required summaryIndex or vectorRecords.`);
    }
    return doc as IndexedDocument;
  });
}
