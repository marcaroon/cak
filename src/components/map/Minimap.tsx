"use client";

import { useEffect, useRef } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { headingOf } from "@/game/vehicle/ChaseCamera";
import { useSettings } from "@/stores/settingsStore";
import { drawArrow, drawParked, headingAngle, type BaseMap } from "./drawMap";

const WIDTH = 232;
const HEIGHT = 148;
const REDRAW_MS = 50;
/** Meter dari pemain ke tepi samping: jalan kaki, mobil pelan, dan mobil cepat. */
const RANGE = { foot: 85, near: 125, far: 225 };
/** Pemain sedikit di bawah tengah supaya jalan di depan lebih terlihat. */
const CENTRE = 0.66;

export function Minimap({ session, base }: { session: GameSession; base: BaseMap }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    let range = RANGE.near;
    const draw = () => {
      const { pose, viewer, player, goal } = session;
      const { gps } = useSettings.getState();
      const target = player.driving ? RANGE.near + (RANGE.far - RANGE.near) * Math.min(1, Math.abs(session.car.speed) / 28) : RANGE.foot;
      range += (target - range) * 0.08;
      const heading = headingAngle(viewer.view);
      const scale = WIDTH / 2 / range;
      const cos = Math.cos(heading) * scale;
      const sin = Math.sin(heading) * scale;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = "#1b2723";
      c.fillRect(0, 0, WIDTH, HEIGHT);
      c.translate(WIDTH / 2, HEIGHT * CENTRE);
      c.rotate(-heading);
      c.scale(scale, scale);
      c.translate(-viewer.x, -viewer.z);
      c.drawImage(base.canvas, base.x0, base.z0);
      const line = gps ? session.ahead(700) : [];
      if (line.length) {
        c.beginPath();
        line.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
        c.strokeStyle = "#ffd021";
        c.lineWidth = 5 / scale;
        c.lineCap = c.lineJoin = "round";
        c.stroke();
      }
      /** Gambar penanda pada titik dunia; yang di luar peta ditahan di tepi. */
      const pin = (x: number, z: number, paint: () => void) => {
        const px = cos * (x - viewer.x) + sin * (z - viewer.z);
        const py = cos * (z - viewer.z) - sin * (x - viewer.x);
        const roomY = py < 0 ? HEIGHT * CENTRE - 11 : HEIGHT * (1 - CENTRE) - 11;
        const k = Math.min(1, (WIDTH / 2 - 11) / Math.max(1, Math.abs(px)), roomY / Math.max(1, Math.abs(py)));
        c.setTransform(dpr, 0, 0, dpr, (WIDTH / 2 + px * k) * dpr, (HEIGHT * CENTRE + py * k) * dpr);
        paint();
      };
      if (goal) {
        pin(goal.x, goal.z, () => {
          c.beginPath();
          c.arc(0, 0, 6, 0, 7);
          c.fillStyle = "#ffffff";
          c.strokeStyle = "#0b6b43";
          c.lineWidth = 3;
          c.fill();
          c.stroke();
        });
      }
      if (!player.driving) {
        pin(pose.x, pose.z, () => {
          c.rotate(headingAngle(headingOf(pose)) - heading);
          drawParked(c, 6);
        });
      }
      // Titik yang sangat jauh di utara selalu tertahan di tepi, jadi menunjukkan arah utara.
      pin(viewer.x, viewer.z - 1e5, () => {
        c.fillStyle = "#ffffff";
        c.font = "700 11px 'Overpass Variable', sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("U", 0, 1);
      });
      c.setTransform(dpr, 0, 0, dpr, (WIDTH / 2) * dpr, HEIGHT * CENTRE * dpr);
      c.rotate(headingAngle(viewer.yaw) - heading);
      drawArrow(c, 8);
    };
    draw();
    const timer = window.setInterval(draw, REDRAW_MS);
    return () => window.clearInterval(timer);
  }, [session, base]);

  return <canvas ref={ref} style={{ width: WIDTH, height: HEIGHT }} className="minimap block flex-none" role="img" aria-label="Minimap" data-testid="minimap" />;
}
