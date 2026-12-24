/** Foto dari ponsel pemain; hanya tersimpan di perangkat ini. */
export interface Photo {
  id: number;
  at: number;
  /** Nama jalan dan jam permainan saat memotret. */
  place: string;
  clock: string;
  blob: Blob;
}

const DB = "surabaya-drive-album";
const STORE = "photos";
/** Foto terlama dibuang bila sudah lebih dari ini. */
export const ALBUM_LIMIT = 60;

const wait = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

async function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
  return wait(request);
}

async function using<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    return await work(db.transaction(STORE, mode).objectStore(STORE));
  } finally {
    db.close();
  }
}

export async function addPhoto(photo: Omit<Photo, "id">): Promise<boolean> {
  try {
    await using("readwrite", async (store) => {
      await wait(store.add(photo));
      const keys = await wait(store.getAllKeys());
      for (const key of keys.slice(0, Math.max(0, keys.length - ALBUM_LIMIT))) store.delete(key);
    });
    return true;
  } catch (error) {
    console.warn("Foto tidak tersimpan", error);
    return false;
  }
}

/** Yang terbaru lebih dulu. */
export async function listPhotos(): Promise<Photo[]> {
  try {
    return (await using("readonly", (store) => wait(store.getAll() as IDBRequest<Photo[]>))).reverse();
  } catch {
    return [];
  }
}

export async function removePhoto(id: number): Promise<void> {
  await using("readwrite", async (store) => void (await wait(store.delete(id))));
}
