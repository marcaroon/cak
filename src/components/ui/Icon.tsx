const PATHS = {
  play: "M8 5.5v13l10.5-6.5z",
  person: "M12 11.5a3.75 3.75 0 100-7.5 3.75 3.75 0 000 7.5zM4.5 20c.6-4 3.4-6 7.5-6s6.9 2 7.5 6",
  car: "M4 17v-4.5L6.2 7h11.6L20 12.5V17zM4 12.5h16M6.5 17v2M17.5 17v2M7 14.7h1.6M15.4 14.7H17",
  sliders: "M5 7h7M16 7h3M5 12h2M11 12h8M5 17h9M18 17h1M14 5v4M9 10v4M16 15v4",
  road: "M9 4.5L5.5 19.5M15 4.5l3.5 15M12 5v2.5M12 10.7v2.6M12 16.5V19",
  restart: "M5.2 11a7 7 0 111.6 6.1M5 6v5h5",
  home: "M4.5 11.5L12 5l7.5 6.5M6.8 9.8V19h10.4V9.8",
  compass: "M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z",
  clock: "M12 20.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM12 9.2V13l2.6 1.8M9.8 2.8h4.4",
  back: "M19 12H5.5M11 6.2L5.2 12l5.8 5.8",
  check: "M5 12.6l4.6 4.6L19 7.4",
} as const;

export type IconName = keyof typeof PATHS;

/** Ikon garis tipis untuk baris menu. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
