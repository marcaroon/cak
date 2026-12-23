"use client";

import { useEffect } from "react";
import { useSettings } from "@/stores/settingsStore";

/** Muat pengaturan tersimpan setelah halaman hidup di browser. */
export function useHydratedSettings(): void {
  useEffect(() => {
    void useSettings.persist.rehydrate();
  }, []);
}
