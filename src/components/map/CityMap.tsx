"use client";

import { useEffect, useRef, useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { useSettings } from "@/stores/settingsStore";
import { headingOf } from "@/game/vehicle/ChaseCamera";
import { drawArrow, drawParked, headingAngle, type BaseMap } from "./drawMap";

interface View {
  x: number;
  z: number;
  /** Piksel CSS per meter. */
  zoom: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.4;

/** Peta satu layar: utara di atas, bisa digeser dan diperbesar. */
export function CityMap({ session, base, onClose }: { session: GameSession; base: BaseMap; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>(() => ({ x: session.viewer.x, z: session.viewer.z, zoom: 0.62 }));
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => setSize({ w: canvas.clientWidth, h: canvas.clientHeight }));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current!;
    if (!size.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const c = canvas.getContext("2d")!;
    const { zoom } = view;
    const at = (x: number, z: number): [number, number] => [(x - view.x) * zoom + size.w / 2, (z - view.z) * zoom + size.h / 2];
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#1b2723";
    c.fillRect(0, 0, size.w, size.h);
    const [ox, oy] = at(base.x0, base.z0);
    c.drawImage(base.canvas, ox, oy, base.canvas.width * zoom, base.canvas.height * zoom);

    const { trial, route, pose, viewer, player } = session;
    if (trial) {
      if (useSettings.getState().gps) {
        c.beginPath();
        route.path.forEach(([x, z], i) => (i ? c.lineTo(...at(x, z)) : c.moveTo(...at(x, z))));
        c.strokeStyle = "#ffd021";
        c.lineWidth = 4;
        c.lineJoin = c.lineCap = "round";
        c.stroke();
      }
    }
    const { jobs, goal } = session;
    if (jobs?.guide) {
      c.beginPath();
      session.ahead(Infinity).forEach(([x, z], i) => (i ? c.lineTo(...at(x, z)) : c.moveTo(...at(x, z))));
      c.strokeStyle = "#ffd021";
      c.lineWidth = 4;
      c.lineJoin = c.lineCap = "round";
      c.stroke();
    }

    c.textAlign = "center";
    c.textBaseline = "middle";
    const taken: [number, number][] = [];
    for (const l of [...base.labels].sort((a, b) => a.rank - b.rank)) {
      if (l.rank > (zoom < 0.5 ? 1 : zoom < 0.9 ? 2 : 3)) continue;
      const [x, y] = at(l.x, l.z);
      if (x < -80 || y < -40 || x > size.w + 80 || y > size.h + 40 || taken.some(([a, b]) => Math.abs(a - x) < 74 && Math.abs(b - y) < 17)) continue;
      taken.push([x, y]);
      c.save();
      c.translate(x, y);
      c.rotate(l.angle);
      c.font = `650 ${l.rank < 2 ? 13 : 12}px 'Overpass Variable', sans-serif`;
      c.lineWidth = 4;
      c.lineJoin = "round";
      c.strokeStyle = "rgba(19,28,24,.92)";
      c.strokeText(l.text, 0, 1);
      c.fillStyle = "#ffffff";
      c.fillText(l.text, 0, 1);
      c.restore();
    }
    if (trial) {
      route.checkpoints.forEach((g, i) => {
        const [x, y] = at(g.x, g.z);
        c.beginPath();
        c.arc(x, y, 10, 0, 7);
        c.fillStyle = i < trial.next ? "#6d7f77" : i === trial.next ? "#ffd021" : "#0b6b43";
        c.fill();
        c.strokeStyle = "#fff";
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = i === trial.next ? "#131c18" : "#fff";
        c.font = "700 11px 'Overpass Variable', sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(i + 1), x, y + 1);
      });
    }
    if (jobs?.target && goal) {
      const [x, y] = at(goal.x, goal.z);
      c.beginPath();
      c.arc(x, y, 7, 0, 7);
      c.fillStyle = "#ffffff";
      c.strokeStyle = "#0b6b43";
      c.lineWidth = 4;
      c.fill();
      c.stroke();
      c.font = "700 13px 'Overpass Variable', sans-serif";
      c.lineWidth = 4;
      c.strokeStyle = "rgba(19,28,24,.92)";
      c.strokeText(jobs.target.name, x, y - 18);
      c.fillText(jobs.target.name, x, y - 18);
    }
    const mark = (x: number, z: number, yaw: number, draw: () => void) => {
      c.save();
      c.translate(...at(x, z));
      c.rotate(headingAngle(yaw));
      draw();
      c.restore();
    };
    if (!player.driving) mark(pose.x, pose.z, headingOf(pose), () => drawParked(c, 9));
    mark(viewer.x, viewer.z, viewer.yaw, () => drawArrow(c, 13));
  }, [view, size, base, session]);

  const zoomBy = (k: number) => setView((v) => ({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * k)) }));

  return (
    <div className="absolute inset-0 z-30 bg-[#131c18]" role="dialog" aria-label="Peta Surabaya Pusat" data-dialog data-testid="city-map">
      <canvas
        ref={ref}
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          drag.current = { id: d.id, x: e.clientX, y: e.clientY };
          setView((v) => ({ ...v, x: v.x - dx / v.zoom, z: v.z - dy / v.zoom }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-[#131c18] to-transparent" aria-hidden />
      <div className="absolute right-[clamp(12px,3vw,40px)] bottom-3 flex gap-1">
        <button type="button" className="map-button" onClick={() => zoomBy(1 / 1.4)} aria-label="Perkecil peta">−</button>
        <button type="button" className="map-button" onClick={() => zoomBy(1.4)} aria-label="Perbesar peta">+</button>
        <button type="button" className="map-button" onClick={() => setView((v) => ({ ...v, x: session.viewer.x, z: session.viewer.z }))}>Posisiku</button>
        <button type="button" className="map-button" onClick={onClose} autoFocus>Tutup peta</button>
      </div>
      <p className="hud-text absolute bottom-4 left-[clamp(12px,3vw,40px)] text-[11px] leading-tight text-white/70">
        Garis jingga putus-putus: batas wilayah
        <br />
        <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </p>
    </div>
  );
}
