"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { disposePerson } from "@/game/people/models";
import { PersonRig } from "@/game/people/PersonRig";
import { CHARACTERS, STYLES, type Style } from "@/game/progress/appearance";
import type { Outfit, Wardrobe } from "@/game/progress/wardrobe";

/** Hanya menggambar saat pilihan berubah, tanpa loop animasi kedua. */
function studio(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(360, 640, false);
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-0.58, 0.58, 1.03, -1.03, 0.1, 10);
  camera.position.set(0, 0.9, 4);
  const key = new THREE.DirectionalLight(0xfff5e8, 2.2);
  key.position.set(2, 3, 4);
  const rim = new THREE.DirectionalLight(0xe0faff, 2);
  rim.position.set(-2, 1, -2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xf5dccb, 1.6), key, rim);
  return {
    draw(outfit: Outfit, back: boolean) {
      const rig = new PersonRig(outfit.model);
      rig.update(0, 0);
      rig.root.rotation.y = (back ? Math.PI : 0) - 0.22;
      scene.add(rig.root);
      try {
        renderer.render(scene, camera);
      } finally {
        rig.dispose();
      }
    },
    close() {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export function CharacterMenu({ wardrobe, onBack }: { wardrobe: Wardrobe; onBack: () => void }) {
  const [index, setIndex] = useState(() => CHARACTERS.findIndex((item) => item.id === wardrobe.active.character));
  const character = CHARACTERS[index];
  const [style, setStyle] = useState<Style>(wardrobe.active.style);
  const [back, setBack] = useState(false);
  const [sample, setSample] = useState<Outfit | null>(null);
  const [drawn, setDrawn] = useState<{ sample: Outfit; style: Style } | null>(null);
  const ready = sample && drawn?.sample === sample && drawn.style === style;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const preview = useRef<ReturnType<typeof studio> | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loaded: Outfit | undefined;
    wardrobe.preview(character.id).then((outfit) => {
      if (cancelled) return disposePerson(outfit.model);
      loaded = outfit;
      setSample(outfit);
    }).catch(() => {
      if (!cancelled) setError("Karakter gagal dimuat.");
    });
    return () => {
      cancelled = true;
      // Setelah Pakai, model menjadi milik dunia permainan.
      if (loaded && loaded !== wardrobe.active) disposePerson(loaded.model);
    };
  }, [wardrobe, character, attempt]);

  useEffect(() => () => {
    preview.current?.close();
    preview.current = null;
  }, []);
  useEffect(() => {
    if (!sample) return;
    const frame = requestAnimationFrame(() => {
      try {
        preview.current ??= studio(container.current!);
        sample.dress(style);
        preview.current.draw(sample, back);
        setDrawn({ sample, style });
      } catch {
        setError("Pratinjau tidak tersedia.");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [sample, style, back]);

  function choose(value: number) {
    setSample(null);
    setDrawn(null);
    setError("");
    setIndex((value + CHARACTERS.length) % CHARACTERS.length);
    if (value === index) setAttempt((n) => n + 1);
  }

  function apply() {
    if (!ready) return;
    if (wardrobe.wear(sample)) onBack();
    else {
      setSample(null);
      setError("Dipakai untuk sesi ini. Gagal menyimpan di browser.");
    }
  }

  return (
    <div className="wardrobe">
      <div className="fitting">
        <div ref={container} role="img" aria-label={`${character.name} dari ${back ? "belakang" : "depan"}`} className={!sample || error ? "invisible" : ""} />
        {!sample && !error && <span role="status">Memuat…</span>}
        {error && <div role="alert" className="px-3 text-center text-sm">{error}
          <button type="button" className="button-plain mt-2 w-full" onClick={() => choose(index)}>Coba lagi</button>
        </div>}
        <button type="button" className="turn" aria-pressed={back} onClick={() => setBack(!back)}>Putar</button>
      </div>
      <div className="flex flex-col justify-between gap-3">
        <h2 className="text-2xl font-extrabold">Karakter</h2>
        <div className="flex items-center justify-between">
          <button type="button" className="step" aria-label="Karakter sebelumnya" autoFocus onClick={() => choose(index - 1)}>‹</button>
          <div aria-live="polite" className="text-center">
            <p className="text-xl leading-tight font-bold">{character.name}</p>
            <p className="text-xs text-white/70">{index + 1} / {CHARACTERS.length}</p>
          </div>
          <button type="button" className="step" aria-label="Karakter berikutnya" onClick={() => choose(index + 1)}>›</button>
        </div>
        <fieldset>
          <legend className="mb-2 font-bold">Pakaian</legend>
          <div className="grid grid-cols-3 gap-2">
            {STYLES.map(({ id, name, swatch }) => (
              <button type="button" className="fabric" key={id} aria-pressed={style === id} onClick={() => setStyle(id)}>
                <span style={{ background: swatch }} />{name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="button-plain" onClick={onBack}>Kembali</button>
          <button type="button" className="button-go disabled:opacity-50" disabled={!ready || !!error} onClick={apply}>Pakai</button>
        </div>
      </div>
    </div>
  );
}
