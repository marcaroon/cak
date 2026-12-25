import { grab, readJson } from "../core/early";
import { chunkPath, mapFiles, mapRoot } from "./mapPaths";
import type { ChunkData, GraphFile, MapManifest, RouteData } from "./mapTypes";

const SUPPORTED_SCHEMA = 1;

export interface WorldMap {
  manifest: MapManifest;
  graph: GraphFile;
  routes: RouteData[];
  baseUrl: string;
}

export class MapLoadError extends Error {}

async function fetchJson<T>(url: string, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return readJson<T>(await grab(url));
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
  const [manifestFile, graphFile, routesFile] = mapFiles(baseUrl);
  const track = async <T>(p: Promise<T>): Promise<T> => {
    const value = await p;
    onPart();
    return value;
  };
  const [manifest, graph, routes] = await Promise.all([
    track(fetchJson<MapManifest>(manifestFile)),
    track(fetchJson<GraphFile>(graphFile)),
    track(fetchJson<RouteData[]>(routesFile)),
  ]);
  if (manifest.schema !== SUPPORTED_SCHEMA) throw new MapLoadError(`Versi skema peta ${manifest.schema} belum didukung.`);
  return { manifest, graph, routes, baseUrl };
}

export function loadChunk(baseUrl: string, id: string): Promise<ChunkData> {
  return fetchJson<ChunkData>(chunkPath(baseUrl, id));
}
