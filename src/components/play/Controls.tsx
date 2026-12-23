/** Daftar tombol. Dipakai di layar pemuatan dan menu jeda. */
const KEYBOARD: { title: string; keys: [string, string][] }[] = [
  { title: "Di mobil", keys: [["W S", "Gas, rem dan mundur"], ["A D", "Setir"], ["Spasi", "Rem tangan"], ["F", "Turun dari mobil"], ["J", "Narik: antar makanan dan orang"], ["H", "Klakson"], ["R", "Kembali ke jalan"]] },
  { title: "Jalan kaki", keys: [["W A S D", "Jalan"], ["Mouse", "Lihat sekeliling"], ["Shift", "Lari"], ["Spasi", "Lompat"], ["E", "Sapa, baca info gedung"], ["1 / 2", "Pilih jawaban"], ["F", "Naik atau pinjam kendaraan"], ["R", "Datangkan mobil"]] },
];
const ALWAYS: [string, string][] = [["C", "Jarak kamera"], ["M", "Peta"], ["Esc", "Jeda"]];
const TOUCH: { title: string; keys: [string, string][] }[] = [
  { title: "Di mobil", keys: [["Kiri", "Setir"], ["Kanan", "Gas dan rem"], ["Turun", "Keluar dari mobil"], ["Tas", "Mulai atau berhenti narik"]] },
  { title: "Jalan kaki", keys: [["Tongkat", "Jalan, dorong penuh untuk lari"], ["Geser", "Lihat sekeliling"], ["Kanan", "Sapa atau naik mobil"], ["Ketuk", "Pilih jawaban di bawah"]] },
];

export function Key({ children }: { children: string }) {
  return <kbd className="key">{children}</kbd>;
}

function List({ keys }: { keys: [string, string][] }) {
  return (
    <dl className="grid gap-1.5">
      {keys.map(([key, action]) => (
        <div key={key} className="flex items-center gap-2.5">
          <dt className="flex w-[92px] flex-none gap-1">{(key.match(/^[A-Z]( [A-Z])+$/) ? key.split(" ") : [key]).map((k) => <Key key={k}>{k}</Key>)}</dt>
          <dd className="leading-tight text-white/80">{action}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Controls({ touch }: { touch: boolean }) {
  return (
    <div className="text-sm" data-testid="controls">
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {(touch ? TOUCH : KEYBOARD).map(({ title, keys }) => (
          <section key={title}>
            <h3 className="pb-2 font-bold">{title}</h3>
            <List keys={keys} />
          </section>
        ))}
      </div>
      {!touch && (
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-white/80">
          {ALWAYS.map(([key, action]) => <span key={key} className="flex items-center gap-2"><Key>{key}</Key>{action}</span>)}
        </p>
      )}
    </div>
  );
}
