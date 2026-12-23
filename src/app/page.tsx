import Link from "next/link";
import { Landing } from "@/components/Landing";

export default function HomePage() {
  return (
    <main className="relative flex min-h-dvh flex-col justify-between bg-night bg-[url(/images/tunjungan.webp)] bg-cover bg-[62%_center]">
      <div className="absolute inset-0 bg-linear-to-r from-night/70 via-night/20 to-transparent max-lg:bg-night/45" aria-hidden />
      <div className="relative flex grow items-center px-[clamp(16px,5vw,80px)] py-10">
        <Landing />
      </div>
      <footer className="hud-text relative flex flex-wrap gap-x-6 gap-y-1 px-[clamp(16px,5vw,80px)] pb-5 text-sm font-medium">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">© OpenStreetMap contributors</a>
        <Link href="/kredit" className="underline-offset-4 hover:underline">Kredit dan lisensi</Link>
      </footer>
    </main>
  );
}
