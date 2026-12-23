import type { WorldMap } from "@/game/geo/mapSource";
import type { RoadEdge, RoadGraph } from "@/game/geo/roadGraph";

/** Peta statis yang digambar sekali: 1 piksel mewakili 1 meter. */
export interface BaseMap {
  canvas: HTMLCanvasElement;
  x0: number;
  z0: number;
  labels: { x: number; z: number; angle: number; text: string; rank: number }[];
}

const MARGIN = 60;
const RANK: Record<string, number> = { primary: 0, secondary: 1, tertiary: 2, unclassified: 3, residential: 3 };

export function drawBaseMap(map: WorldMap, graph: RoadGraph): BaseMap {
  const { boundary } = map.manifest;
  const xs = boundary.map((p) => p[0]);
  const zs = boundary.map((p) => p[1]);
  const x0 = Math.min(...xs) - MARGIN;
  const z0 = Math.min(...zs) - MARGIN;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(Math.max(...xs) + MARGIN - x0);
  canvas.height = Math.ceil(Math.max(...zs) + MARGIN - z0);
  const c = canvas.getContext("2d")!;
  c.translate(-x0, -z0);
  c.lineCap = c.lineJoin = "round";

  const area = new Path2D();
  boundary.forEach(([x, z], i) => (i ? area.lineTo(x, z) : area.moveTo(x, z)));
  area.closePath();
  c.fillStyle = "#1b2723";
  c.fillRect(x0, z0, canvas.width, canvas.height);
  c.fillStyle = "#26352f";
  c.fill(area);

  c.fillStyle = "#3f7f9d";
  for (const ring of map.graph.water) {
    c.beginPath();
    for (let i = 0; i < ring.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, ring[i] / 10, ring[i + 1] / 10);
    c.fill();
  }
  c.strokeStyle = "#3a4b44";
  c.lineWidth = 2;
  for (const line of map.graph.minor) {
    c.beginPath();
    for (let i = 0; i < line.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, line[i] / 10, line[i + 1] / 10);
    c.stroke();
  }
  const trace = (e: RoadEdge) => {
    c.beginPath();
    for (let i = 0; i < e.points.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, e.points[i], e.points[i + 1]);
    c.stroke();
  };
  const order = [...graph.edges].sort((a, b) => a.width - b.width);
  for (const pass of ["casing", "fill"] as const) {
    for (const e of order) {
      const service = e.roadClass.startsWith("service");
      if (pass === "casing" && service) continue;
      c.strokeStyle = pass === "casing" ? "#131c18" : service ? "#53655d" : e.roadClass.startsWith("primary") ? "#f3efe2" : "#c9d1cb";
      c.lineWidth = Math.max(4, e.width) + (pass === "casing" ? 4 : 0) - (service ? 1 : 0);
      trace(e);
    }
  }
  c.setLineDash([14, 10]);
  c.strokeStyle = "#f08a3c";
  c.lineWidth = 4;
  c.stroke(area);

  return { canvas, x0, z0, labels: placeLabels(graph) };
}

/** Satu label per nama jalan, di ruas terpanjangnya. */
function placeLabels(graph: RoadGraph): BaseMap["labels"] {
  const longest = new Map<string, { edge: RoadEdge; length: number }>();
  for (const edge of graph.edges) {
    if (!edge.core || !edge.name || !(edge.roadClass in RANK)) continue;
    let length = 0;
    for (let i = 2; i < edge.points.length; i += 2) length += Math.hypot(edge.points[i] - edge.points[i - 2], edge.points[i + 1] - edge.points[i - 1]);
    if (length > (longest.get(edge.name)?.length ?? 40)) longest.set(edge.name, { edge, length });
  }
  return [...longest].map(([name, { edge, length }]) => {
    const p = edge.points;
    let left = length / 2;
    let i = 0;
    for (; i + 5 < p.length; i += 2) {
      const d = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      if (left <= d) break;
      left -= d;
    }
    let angle = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
    if (Math.abs(angle) > Math.PI / 2) angle += Math.PI;
    return { x: (p[i] + p[i + 2]) / 2, z: (p[i + 1] + p[i + 3]) / 2, angle, text: name.replace(/^Jalan /, "Jl. "), rank: RANK[edge.roadClass] };
  });
}

/** Penanda mobil: panah menghadap ke atas pada koordinat lokal. */
export function drawArrow(c: CanvasRenderingContext2D, size: number): void {
  c.beginPath();
  c.moveTo(0, -size);
  c.lineTo(size * 0.72, size * 0.8);
  c.lineTo(0, size * 0.42);
  c.lineTo(-size * 0.72, size * 0.8);
  c.closePath();
  c.fillStyle = "#ffd021";
  c.strokeStyle = "#131c18";
  c.lineWidth = size * 0.28;
  c.lineJoin = "round";
  c.stroke();
  c.fill();
}

/** Penanda mobil yang sedang ditinggal. */
export function drawParked(c: CanvasRenderingContext2D, size: number): void {
  c.beginPath();
  c.roundRect(-size * 0.5, -size, size, size * 2, size * 0.35);
  c.fillStyle = "#ffffff";
  c.strokeStyle = "#131c18";
  c.lineWidth = size * 0.28;
  c.stroke();
  c.fill();
}

/** Yaw permainan (0 ke selatan, naik ke timur) menjadi sudut kanvas dengan utara di atas. */
export const headingAngle = (yaw: number): number => Math.PI - yaw;
