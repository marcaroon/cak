/**
 * Unduhan yang dimulai sebelum permainan memintanya, misalnya selagi halaman awal dibaca.
 * Hasilnya dipakai sekali; bila gagal atau sudah lama, berkasnya diambil lagi seperti biasa.
 */
const FRESH_MS = 10 * 60e3;

const early = new Map<string, { data: Promise<unknown>; at: number }>();

/** Kode permainan lebih mendesak daripada isinya, jadi unduhan awal mengalah. */
async function file(url: string, priority: RequestPriority = "auto"): Promise<ArrayBuffer> {
  const response = await fetch(url, { priority });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}

function picture(url: string, priority: RequestPriority = "auto"): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.fetchPriority = priority;
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Gambar ${url.split("/").pop()} gagal dimuat`));
    image.src = url;
  });
}

function begin<T>(url: string, load: (url: string, priority: RequestPriority) => Promise<T>): Promise<T> {
  const known = early.get(url);
  if (known && Date.now() - known.at < FRESH_MS) return known.data as Promise<T>;
  const entry = { data: load(url, "low"), at: Date.now() };
  entry.data.catch(() => early.get(url) === entry && early.delete(url));
  early.set(url, entry);
  return entry.data;
}

async function take<T>(url: string, load: (url: string) => Promise<T>): Promise<T> {
  const known = early.get(url);
  early.delete(url);
  if (known && Date.now() - known.at < FRESH_MS) {
    try {
      return (await known.data) as T;
    } catch {
      // Diambil lagi di bawah.
    }
  }
  return load(url);
}

export const fetchAhead = (url: string) => begin(url, file);
export const pictureAhead = (url: string) => begin(url, picture);
/** Isi berkas ini, dari unduhan awal bila ada. */
export const grab = (url: string) => take(url, file);
export const grabPicture = (url: string) => take(url, picture);
export const readJson = <T>(data: ArrayBuffer) => JSON.parse(new TextDecoder().decode(data)) as T;

/** Lepaskan yang tidak jadi dipakai. */
export function forgetEarly(): void {
  early.clear();
}
