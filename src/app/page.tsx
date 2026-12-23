import Link from "next/link";
import { Landing } from "@/components/Landing";

export default function HomePage() {
  return (
    <main className="photo relative h-dvh">
      <div className="menu">
        <Landing />
        <footer className="hud-text menu-aside gap-1! text-[11px]! text-white/70">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="hover:underline">© OpenStreetMap contributors</a>
          <Link href="/kredit" className="hover:underline">Kredit dan lisensi</Link>
        </footer>
      </div>
    </main>
  );
}
