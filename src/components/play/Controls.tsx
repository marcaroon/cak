type Keys = [string, string][];

/** Daftar tombol. Yang ditampilkan hanya yang berlaku saat itu. */
const KEYBOARD: Record<"car" | "foot", Keys> = {
  car: [["W S", "Gas, rem dan mundur"], ["A D", "Setir"], ["Spasi", "Rem tangan"], ["F", "Turun dari mobil"], ["J", "Narik"], ["H", "Klakson"], ["R", "Kembali ke jalan"]],
  foot: [["W A S D", "Jalan"], ["Mouse", "Lihat sekeliling"], ["Shift", "Lari"], ["Spasi", "Lompat"], ["E", "Sapa, baca info gedung"], ["1 2", "Pilih jawaban"], ["F", "Naik atau pinjam kendaraan"], ["R", "Datangkan mobil"]],
};
const ALWAYS: Keys = [["C", "Jarak kamera"], ["M", "Peta"], ["Esc", "Jeda"]];
const TOUCH: Record<"car" | "foot", Keys> = {
  car: [["Kiri", "Setir"], ["Kanan", "Gas dan rem"], ["Turun", "Keluar dari mobil"], ["Tas", "Mulai atau berhenti narik"]],
  foot: [["Tongkat", "Jalan, dorong penuh untuk lari"], ["Geser", "Lihat sekeliling"], ["Kanan", "Sapa atau naik mobil"], ["Ketuk", "Pilih jawaban di bawah"]],
};

export function Key({ children }: { children: string }) {
  return <kbd className="key">{children}</kbd>;
}

/** Rata kanan di sudut bawah layar: keterangannya dulu, lalu tombolnya. */
export function Controls({ touch, foot = false }: { touch: boolean; foot?: boolean }) {
  const mode = foot ? "foot" : "car";
  const keys = touch ? TOUCH[mode] : [...KEYBOARD[mode], ...ALWAYS];
  return (
    <dl className="menu-aside hud-text" data-testid="controls">
      {keys.map(([key, action]) => (
        <div key={key} className="flex flex-row-reverse items-center gap-2">
          <dt className="flex min-w-[18px] justify-end gap-1">{(touch ? [key] : key.split(" ")).map((k) => <Key key={k}>{k}</Key>)}</dt>
          <dd>{action}</dd>
        </div>
      ))}
    </dl>
  );
}
