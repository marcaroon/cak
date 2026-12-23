"use client";

import dynamic from "next/dynamic";

/** Three.js dan Rapier hanya dimuat di browser. */
const PlayScreen = dynamic(() => import("./PlayScreen"), {
  ssr: false,
  loading: () => <main className="grid h-dvh place-items-center bg-night text-lg font-semibold text-white/80">Menyiapkan mesin 3D…</main>,
});

export function PlayLoader() {
  return <PlayScreen />;
}
