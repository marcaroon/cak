const MAP_ID = "surabaya-pusat";

export function mapRoot(): string {
  const base = process.env.NEXT_PUBLIC_MAP_BASE_URL?.replace(/\/$/, "");
  return `${base || "/maps"}/${MAP_ID}`;
}

/** Manifes, jaringan jalan, dan rute; manifes selalu yang pertama. */
export const mapFiles = (base: string) => ["manifest", "graph", "routes"].map((name) => `${base}/${name}.json`) as [string, string, string];

export const chunkPath = (base: string, id: string) => `${base}/chunks/${id}.json`;
