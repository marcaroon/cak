import type { ChunkData, GraphFile, MapManifest, RouteData } from "./mapTypes";

const MAP_ID = "surabaya-pusat";
const SUPPORTED_SCHEMA = 1;

export interface WorldMap {
  manifest: MapManifest;
  graph: GraphFile;
  routes: RouteData[];
  baseUrl: string;
}

export class MapLoadError extends Error {}

export function mapRoot(): string {
  const base = process.env.NEXT_PUBLIC_MAP_BASE_URL?.replace(/\/$/, "");
  return `${base || "/maps"}/${MAP_ID}`;
}

async function fetchJson<T>(url: string, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }
  throw new MapLoadError(`Gagal memuat ${url.split("/").pop()}: ${last instanceof Error ? last.message : last}`);
}

export async function loadWorldMap(onPart: () => void): Promise<WorldMap> {
  const root = mapRoot();
  const { version } = await fetchJson<{ version: string }>(`${root}/latest.json`);
  const baseUrl = `${root}/${version}`;
  const track = async <T>(p: Promise<T>): Promise<T> => {
    const value = await p;
    onPart();
    return value;
  };
  const [manifest, graph, routes] = await Promise.all([
    track(fetchJson<MapManifest>(`${baseUrl}/manifest.json`)),
    track(fetchJson<GraphFile>(`${baseUrl}/graph.json`)),
    track(fetchJson<RouteData[]>(`${baseUrl}/routes.json`)),
  ]);
  if (manifest.schema !== SUPPORTED_SCHEMA) throw new MapLoadError(`Versi skema peta ${manifest.schema} belum didukung.`);
  return { manifest, graph, routes, baseUrl };
}

export function loadChunk(baseUrl: string, id: string): Promise<ChunkData> {
  return fetchJson<ChunkData>(`${baseUrl}/chunks/${id}.json`);
}
