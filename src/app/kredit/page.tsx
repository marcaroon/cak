import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Kredit dan lisensi" };

const SOFTWARE: [string, string][] = [
  ["Next.js, React", "MIT"], ["Three.js, React Three Fiber, react-three-rapier", "MIT"], ["Rapier", "Apache-2.0"], ["Zustand, Tailwind CSS", "MIT"], ["Font Overpass oleh Red Hat, Delve Fonts", "SIL OFL 1.1"],
];

const SOUNDS: [string, string, string][] = [
  ["jalan", "Kang_Alpin", "https://freesound.org/s/611054/"],
  ["burung di kampus ITS", "bagustris", "https://freesound.org/s/395780/"],
  ["mobil", "NachtmahrTV", "https://freesound.org/s/556692/"],
  ["motor", "jonatantevaniemi", "https://freesound.org/s/773004/"],
  ["motor lewat", "nickpursehouse", "https://freesound.org/s/509522/"],
  ["hujan", "Kresiek The Furry", "https://opengameart.org/content/amb-rain-loop-1"],
  ["guntur", "unfa", "https://freesound.org/s/124548/"],
  ["pintu", "looneybits", "https://opengameart.org/content/cardoorsfx"],
  ["langkah kaki", "GboxMikeFozzy", "https://opengameart.org/content/footsteps-0"],
];

export default function CreditsPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-6 py-12 text-[15px] leading-relaxed">
      <h1 className="menu-title">Kredit dan lisensi</h1>
      <h2 className="mt-8 text-base font-semibold">Data peta</h2>
      <p className="mt-2 text-white/85">
        Jalan, sungai, taman, dan denah gedung berasal dari{" "}
        <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, tersedia di bawah Open Database License (ODbL) 1.0.
        Peta siap main di folder <code>/maps</code> adalah basis data turunan dan dibagikan dengan lisensi yang sama.
      </p>
      <p className="mt-3 text-white/85">
        Tinggi gedung berasal dari{" "}
        <a className="underline" href="https://sites.research.google/gr/open-buildings/temporal/" target="_blank" rel="noreferrer">Google Open Buildings 2.5D Temporal</a>{" "}
        (<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>), dipotong dan diringkas per gedung.
      </p>
      <p className="mt-3 text-white/85">
        Tinggi sebagian gedung, lebar sebagian jalan, marka, pohon, lampu, dan papan toko adalah perkiraan. Nama usaha di papan toko bersifat umum dan tidak merujuk ke usaha tertentu.
      </p>
      <h2 className="mt-8 text-base font-semibold">Cuaca</h2>
      <p className="mt-2 text-white/85">
        Prakiraan cuaca Surabaya bersumber dari{" "}
        <a className="underline" href="https://www.bmkg.go.id/data/prakiraan-cuaca" target="_blank" rel="noreferrer">BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)</a>. Bila BMKG tidak bisa dihubungi, dipakai{" "}
        <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo.com</a> (CC BY 4.0). Sumber yang sedang dipakai tampil di menu jeda.
      </p>
      <h2 className="mt-8 text-base font-semibold">Aset game</h2>
      <p className="mt-2 text-white/85">Semua kendaraan, Gedung Siola, Hotel Majapahit, fasad khas Jalan Tunjungan, tempat khas kota, perabot jalan, dan tekstur bangunan dibuat khusus untuk Surabaya Drive. Merek di reklame, gerobak, dan kendaraan adalah rekaan. Nama gedung seperti Varna Hotel, Graha Tunjungan, dan Tunjungan Plaza adalah penanda tempat; game ini tidak berafiliasi dengan pemiliknya.</p>
      <p className="mt-3 text-white/85">
        Karakter dan animasi orang berasal dari{" "}
        <a className="underline" href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noreferrer">Microsoft Rocketbox</a>, © 2020 Microsoft, disederhanakan untuk web dan dipakai dengan{" "}
        <a className="underline" href="/models/people/LICENSE.txt" target="_blank">lisensi MIT</a>.
      </p>
      <p className="mt-3 text-white/85">
        Rekaman suara (CC0):{" "}
        {SOUNDS.map(([what, who, id], i) => (
          <Fragment key={id}>
            {i > 0 && ", "}
            {what} oleh <a className="underline" href={id} target="_blank" rel="noreferrer">{who}</a>
          </Fragment>
        ))}
        . Suara lainnya dibuat oleh kode.
      </p>
      <h2 className="mt-8 text-base font-semibold">Perangkat lunak dan font</h2>
      <dl className="mt-2">
        {SOFTWARE.map(([name, license]) => (
          <div key={name} className="flex justify-between gap-6 border-b border-white/15 py-2">
            <dt>{name}</dt>
            <dd className="flex-none text-white/75">{license}</dd>
          </div>
        ))}
      </dl>
      <div className="rows mt-8 w-[280px]"><Link href="/" className="row"><Icon name="back" />Kembali</Link></div>
    </main>
  );
}
