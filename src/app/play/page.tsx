import type { Metadata } from "next";
import { PlayLoader } from "@/components/play/PlayLoader";

export const metadata: Metadata = { title: "Berkendara" };

export default function PlayPage() {
  return <PlayLoader />;
}
