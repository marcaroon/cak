import { loadChunk } from "../geo/mapSource";
import { buildChunkGeometry, transferables, type ChunkGeometry } from "./chunkGeometry";

export interface ChunkRequest {
  id: string;
  baseUrl: string;
  waterLevel: number;
}

export type ChunkResponse = { id: string; geometry: ChunkGeometry } | { id: string; error: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<ChunkRequest>) => void) | null; postMessage(m: ChunkResponse, t?: Transferable[]): void };

scope.onmessage = async ({ data }) => {
  try {
    const geometry = buildChunkGeometry(await loadChunk(data.baseUrl, data.id), data.waterLevel);
    scope.postMessage({ id: data.id, geometry }, transferables(geometry));
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
