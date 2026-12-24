import { useEffect, useRef, useState } from "react";
import type { GameSession } from "@/game/core/GameSession";
import { balance, isVehicle, PAINTS, paints, price, readWallet, VEHICLES, vehicles, type Item } from "@/game/progress/wallet";
import { formatRupiah } from "@/lib/format";
import { useGame } from "@/stores/gameStore";
import { Icon } from "../ui/Icon";
import { Swatches } from "../ui/Swatches";

/** Garasi di sisi kiri; kendaraannya sendiri diperlihatkan di kota oleh `Showroom`. */
export function GarageMenu({ session, onBack }: { session: GameSession; onBack: () => void }) {
  const [wallet, setWallet] = useState(readWallet);
  const [message, setMessage] = useState("");
  const models = useGame((s) => s.garageModels);
  const money = balance(wallet);
  const repair = session.repairCost;
  const body = useRef<HTMLDivElement>(null);

  // Fokus awal ada di Kembali, di ujung daftar; di ponsel itu menggulung judul dan saldo ke luar layar.
  useEffect(() => {
    const menu = body.current?.closest(".menu");
    if (menu) menu.scrollTop = 0;
  }, []);

  useEffect(() => {
    const { showroom, garage } = session;
    showroom?.vehicle(garage.active.seed === null ? session.car.spec.kind : "hatchback");
    return () => showroom?.vehicle(null);
  }, [session]);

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

  function mend() {
    const next = session.repair();
    setWallet(next ?? readWallet());
    setMessage(next ? "Bodi sudah mulus lagi." : "Gagal menyimpan. Periksa saldo dan penyimpanan browser.");
  }

  const colors = paints.map((id) => {
    const active = wallet.paint === id;
    const owned = wallet.paid[id] !== undefined;
    const lack = owned ? 0 : price(id) - money;
    const note = active ? "Terpasang" : owned ? "Milikmu" : lack > 0 ? `Kurang ${formatRupiah(lack)}` : formatRupiah(price(id));
    return { id, name: PAINTS[id].name, color: PAINTS[id].color, note, disabled: active || lack > 0 };
  });

  return (
    <div ref={body} className="menu-body menu-tall garage">
      <div className="flex items-baseline justify-between">
        <h2 className="menu-title">Garasi</h2>
        <p className="text-[13px] text-white/60" role="status">Saldo <span className="pl-1 text-white tabular-nums">{formatRupiah(money)}</span></p>
      </div>
      <div>
        <Swatches label="Cat" items={colors} value={wallet.paint} onPick={buy} />
        <div className="rows garage-list mt-2">
          {repair > 0 && (
            <button type="button" className="row min-h-9" disabled={repair > money} aria-label="Perbaiki bodi" onClick={mend}>
              Ketok magic
              <span className="value">{repair > money ? `Kurang ${formatRupiah(repair - money)}` : `Perbaiki ${formatRupiah(repair)}`}</span>
            </button>
          )}
          {(["hatchback", ...vehicles] as const).map((id) => {
            const name = id === "hatchback" ? "Suro" : VEHICLES[id].name;
            const owned = id === "hatchback" || wallet.paid[id] !== undefined;
            const cost = id === "hatchback" ? 0 : price(id);
            const current = session.player.driving && session.garage.active.seed === null && session.car.spec.kind === id;
            const model = id === "hatchback" ? "ready" : models[id];
            const lack = owned ? 0 : cost - money;
            const action = model === "failed" ? "Gagal dimuat" : !model ? "Memuat…" : current ? "Dipakai" : owned ? "Datangkan" : "Beli";
            return (
              <button
                type="button"
                key={id}
                className="row min-h-9"
                disabled={model !== "ready" || current || lack > 0}
                aria-label={`${action} ${name}`}
                onClick={() => {
                  if (!owned) return buy(id);
                  setMessage(session.deliver(id));
                  session.showroom?.vehicle(id);
                }}
              >
                {name}
                <span className="value">
                  {lack > 0 && model === "ready" ? `Kurang ${formatRupiah(lack)}` : action}
                  {!owned && lack <= 0 && model === "ready" && <span className="pl-2 opacity-70">{formatRupiah(cost)}</span>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="garage-foot">
          <p className="min-h-9 leading-tight text-white/60" aria-live="polite">{message || "Dekati kendaraan yang diparkir untuk naik."}</p>
          <div className="rows">
            <button type="button" autoFocus className="row" onClick={onBack}><Icon name="back" />Kembali</button>
          </div>
        </div>
      </div>
    </div>
  );
}
