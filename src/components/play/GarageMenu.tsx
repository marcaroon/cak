import { useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { balance, isVehicle, PAINT_PRICE, PAINTS, paints, price, readWallet, VEHICLES, vehicles, type Item } from "@/game/progress/wallet";
import { formatRupiah } from "@/lib/format";
import { useGame } from "@/stores/gameStore";

export function GarageMenu({ session, onBack }: { session: GameSession; onBack: () => void }) {
  const [wallet, setWallet] = useState(readWallet);
  const [message, setMessage] = useState("");
  const models = useGame((s) => s.garageModels);
  const money = balance(wallet);

  function buy(item: Item) {
    const next = session.buy(item);
    if (!next) {
      setWallet(readWallet());
      setMessage("Gagal menyimpan. Periksa saldo dan penyimpanan browser.");
      return;
    }
    setWallet(next);
    setMessage(isVehicle(item) ? `${VEHICLES[item].name} dibeli. Pilih Datangkan untuk membawanya ke tepi jalan.` : `Cat ${PAINTS[next.paint].name.toLowerCase()} terpasang.`);
  }

  return (
    <div className="garage">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-extrabold">Garasi</h2>
        <p className="ml-auto text-sm text-white/80" role="status">Saldo <strong className="ml-1 text-lg text-amber tabular-nums">{formatRupiah(money)}</strong></p>
        <button type="button" autoFocus className="button-plain min-h-11 px-4 text-sm" onClick={onBack}>Kembali</button>
      </header>
      <div className="mt-3 grid gap-5 min-[540px]:grid-cols-2">
        <section>
          <h3 className="mb-2 flex items-baseline justify-between font-bold">Cat <span className="text-sm font-normal text-white/75">Hijau gratis, lainnya {formatRupiah(PAINT_PRICE)}</span></h3>
          <div className="grid grid-cols-2 gap-2">
            {paints.map((id) => {
              const { color, name } = PAINTS[id];
              const active = wallet.paint === id;
              const owned = wallet.paid[id] !== undefined;
              const lack = owned ? 0 : price(id) - money;
              const action = active ? "Terpasang" : owned ? "Pakai" : lack > 0 ? `Kurang ${formatRupiah(lack)}` : "Beli & pakai";
              return (
                <button type="button" key={id} className="paint-choice" aria-pressed={active} disabled={active || lack > 0} onClick={() => buy(id)}>
                  <span className="flex items-center justify-center gap-2 font-bold">
                    <span className="size-4 rounded-full border border-white/40" style={{ background: color }} />
                    {name}
                  </span>
                  <span className="text-xs">{action}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section>
          <h3 className="mb-2 font-bold">Kendaraan</h3>
          {(["hatchback", ...vehicles] as const).map((id) => {
            const name = id === "hatchback" ? "Suro" : VEHICLES[id].name;
            const owned = id === "hatchback" || wallet.paid[id] !== undefined;
            const cost = id === "hatchback" ? 0 : price(id);
            const current = session.player.driving && session.garage.active.seed === null && session.car.spec.kind === id;
            const model = id === "hatchback" ? "ready" : models[id];
            const disabled = model !== "ready" || current || (!owned && cost > money);
            const action = model === "failed" ? "Gagal dimuat" : !model ? "Memuat…" : current ? "Dipakai" : owned ? "Datangkan" : "Beli";
            return (
              <div className="flex min-h-12 items-center justify-between border-t border-white/10" key={id}>
                <div className="text-sm font-bold">
                  {name}
                  <p className="text-xs font-normal text-white/75">{owned ? "Milikmu" : formatRupiah(cost)}</p>
                </div>
                <button type="button" disabled={disabled} className="vehicle-action" aria-label={`${action} ${name}`}
                  onClick={() => owned ? setMessage(session.deliver(id)) : buy(id)}>
                  {action}
                  {!owned && cost > money && <span className="block text-xs font-normal">Kurang {formatRupiah(cost - money)}</span>}
                </button>
              </div>
            );
          })}
        </section>
      </div>
      <p className="mt-3 text-sm text-white/80" aria-live="polite">{message || "Dekati kendaraan yang diparkir untuk naik."}</p>
    </div>
  );
}
