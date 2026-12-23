import { paintFacades } from "./facadeTextures";
import { paintNoise } from "./pen";
import { paintSurfaces } from "./surfaceTextures";

export type PaintKind = "surface" | "facade" | "noise";
export interface PaintRequest {
  kind: PaintKind;
  size: number;
}
export type PaintResponse = { kind: PaintKind; data: Uint8Array<ArrayBuffer> } | { kind: PaintKind; error: string };

const PAINTERS: Record<PaintKind, (size: number) => Uint8Array<ArrayBuffer>> = { surface: paintSurfaces, facade: paintFacades, noise: paintNoise };

const scope = self as unknown as { onmessage: ((e: MessageEvent<PaintRequest>) => void) | null; postMessage(m: PaintResponse, t?: Transferable[]): void };

scope.onmessage = ({ data: { kind, size } }) => {
  try {
    const data = PAINTERS[kind](size);
    scope.postMessage({ kind, data }, [data.buffer]);
  } catch (error) {
    scope.postMessage({ kind, error: error instanceof Error ? error.message : String(error) });
  }
};
