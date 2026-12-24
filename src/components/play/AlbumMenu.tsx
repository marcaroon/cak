"use client";

import { useEffect, useMemo, useState } from "react";
import { listPhotos, removePhoto, type Photo } from "@/game/progress/album";
import { Icon } from "../ui/Icon";

/** Album foto ponsel: fotonya memenuhi layar, pilihannya kecil di kiri. */
export function AlbumMenu({ onDone }: { onDone: () => void }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let gone = false;
    void listPhotos().then((list) => !gone && setPhotos(list));
    return () => {
      gone = true;
    };
  }, []);
  const photo = photos?.[Math.min(at, photos.length - 1)];
  const url = useMemo(() => (photo ? URL.createObjectURL(photo.blob) : null), [photo]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const remove = async () => {
    if (!photo) return;
    await removePhoto(photo.id);
    setPhotos(await listPhotos());
  };
  const count = photos?.length ?? 0;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- foto lokal dari perangkat, tidak lewat server */}
      {url && <img src={url} alt={`Foto di ${photo!.place || "Surabaya"}`} className="absolute top-1/2 right-[clamp(16px,4vw,56px)] max-h-[82%] w-auto max-w-[52%] -translate-y-1/2" data-testid="photo" />}
      <div className="menu-body w-[220px]">
        <h2 className="menu-title">Album</h2>
        <p className="text-xs text-white/60">{!photos ? "Membuka album" : photo ? `${Math.min(at, count - 1) + 1} dari ${count}, ${photo.place || "Surabaya"} ${photo.clock}` : "Belum ada foto. Buka ponsel, lalu pilih Kamera."}</p>
        <div className="rows mt-3">
          <button type="button" className="row" autoFocus onClick={onDone}><Icon name="play" />Lanjutkan</button>
          {count > 1 && <button type="button" className="row" onClick={() => setAt((n) => (Math.min(n, count - 1) + 1) % count)}><Icon name="restart" />Foto berikutnya</button>}
          {url && <a className="row" href={url} download={`surabaya-${photo!.id}.jpg`}><Icon name="check" />Unduh</a>}
          {photo && <button type="button" className="row" onClick={() => void remove()}><Icon name="back" />Hapus foto ini</button>}
        </div>
      </div>
    </>
  );
}
