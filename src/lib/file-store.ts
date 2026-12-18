/* Original photos and PDFs of notes and course files, kept in the browser (IndexedDB),
   so the buddy can show them again later. localStorage only holds their text. */

const DB = "studia-files";
const STORE = "blobs";
/** Bigger files are only kept as text. */
const MAX_BYTES = 20 * 1024 * 1024;

let db: Promise<IDBDatabase> | null = null;

function open() {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Worth keeping: something the student can look at again. */
export const isViewable = (f: { type: string; size: number }) =>
  (f.type.startsWith("image/") || f.type === "application/pdf") && f.size <= MAX_BYTES;

/** Keeps the original of a note or file (no-op for other file types, or if storage fails). */
export async function keepOriginal(id: string, file: File) {
  if (!isViewable(file)) return;
  try {
    await run("readwrite", (s) => s.put(file, id));
  } catch {
    // Private mode or storage full: the text is still there.
  }
}

export async function getOriginal(id: string): Promise<Blob | null> {
  try {
    return ((await run("readonly", (s) => s.get(id))) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function dropOriginal(id: string) {
  try {
    await run("readwrite", (s) => s.delete(id));
  } catch {
    // nothing to do
  }
}
