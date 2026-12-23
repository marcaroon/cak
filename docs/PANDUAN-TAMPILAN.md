# Panduan tampilan

Brief pemilik untuk semua yang tampil di layar. Berlaku untuk Claude dan Codex. **Baca sebelum membuat atau mengubah menu, HUD, tulisan, atau tombol.** Bila tugas terasa bertentangan dengan panduan ini, tanyakan dulu ke pemilik.

Acuannya GTA VI: kotanya yang utama, tampilan hanya membantu.

## Yang diminta pemilik

| Permintaan | Artinya di kode |
| --- | --- |
| "terlalu tebal dan mengganggu, buat lebih minimalis dan lebih kecil" | Petunjuk tombol 11–12 px, garis tipis, hilang sendiri |
| "subtitle terlalu besar dan terlalu menutupi" | Takarir paling besar 13 px di tepi bawah, tanpa kotak |
| "progress misi dan pendapatan, taruh samping kecil" | Dua baris kecil di samping minimap |
| "kurang minimalis" (menu Karakter berkotak, 23 Desember 2026) | Menu tanpa kotak di sisi kiri, karakternya berdiri di kota |

## Aturan

1. **Tanpa kotak.** Tidak ada panel, kartu, atau tombol berlatar warna, baik saat bermain maupun di menu. Supaya terbaca, pakai bayangan huruf (`hud-text`) atau gradasi gelap dari sisi kiri (`menu`). Satu-satunya bidang terang adalah sorotan baris yang sedang dipilih.
2. **Kecil.** Batas atas ukuran huruf:

   | Tempat | Paling besar |
   | --- | --- |
   | HUD | 24 px, hanya untuk angka kecepatan. Selebihnya 11–14 px |
   | Hitungan mundur | 36 px, di tepi atas |
   | Judul menu | 22 px |
   | Baris menu | 15 px |
   | Keterangan | 11–13 px |
   | Judul halaman awal dan waktu di hasil lomba | 36 px |

3. **Di pinggir.** Tengah layar milik kota. HUD di sudut dan tepi, menu di kolom kiri selebar 280–460 px.
4. **Muncul saat berguna.** Selain minimap, jam, dan kecepatan, semuanya hilang sendiri. HUD disembunyikan selama jeda dan hasil lomba.
5. **Perlihatkan bendanya, bukan gambarnya.** Karakter, mobil, atau benda lain yang dipilih tampil langsung di kota lewat `Showroom`. Jangan membuat kanvas pratinjau, kartu gambar, atau latar studio.
6. **Satu tekanan.** Hanya satu pilihan yang disorot. Kuning (`amber`) dipakai untuk tindakan utama di halaman awal, garis pilihan aktif, dan fokus keyboard, bukan sebagai latar tombol.
7. **Tulisan seperlunya.** Nama pilihan cukup satu atau dua kata. Keterangan hanya bila pemain tidak bisa menebaknya.
8. **Tetap bisa dipakai semua orang.** Target sentuh minimal 36 px pada layar pendek dan 44 px untuk kontrol berkendara. Semua menu bisa dijalankan dengan Tab, panah, dan Enter. Warna tidak boleh menjadi satu-satunya penanda.
9. **Peringatan tidak boleh hilang.** Pesan `warn` tetap tampil di Layar bersih. Pakai `notify(teks, "warn")` untuk penolakan dan kegagalan, `info` untuk pemberitahuan biasa.

Meniru susunannya boleh, meniru asetnya tidak: jangan memakai logo, huruf, ikon, atau gambar milik GTA.

## Bagian siap pakai

Pakai yang sudah ada sebelum menulis gaya baru. Semua gaya ada di `src/app/globals.css`.

| Kebutuhan | Pakai |
| --- | --- |
| Layar menu di atas permainan | `Panel` (`src/components/ui/Panel.tsx`), isinya `<div className="menu-body w-[280px]">` |
| Judul di atas, pilihan di bawah | tambahkan `menu-tall` |
| Daftar pilihan | `<div className="rows">` berisi `<button className="row">` atau `<Link className="row">` |
| Nilai di ujung kanan baris | `<span className="value">` di dalam `row` |
| Ikon garis tipis | `Icon` (`src/components/ui/Icon.tsx`) |
| Pilihan warna atau motif | `Swatches` (`src/components/ui/Swatches.tsx`) |
| Baris pengaturan | `setting`, `choices`, `switch`; contohnya di `SettingsForm.tsx` |
| Keterangan di sudut kanan bawah | `menu-aside` |
| Tulisan saat bermain | `hud-text` |
| Tombol sentuh | `touch-pad` dan `Glyph` di `TouchControls.tsx`: ikon garis di atas bayangan lembut, tanpa garis tepi, kuning saat ditekan |
| Memperlihatkan karakter atau kendaraan | `session.showroom` (`src/game/view/Showroom.ts`) |

Contoh menu yang sesuai:

```tsx
<Panel label="Halte" onClose={tutup}>
  <div className="menu-body w-[280px]">
    <h2 className="menu-title">Halte Tunjungan</h2>
    <div className="rows mt-3">
      <button type="button" className="row" autoFocus onClick={naik}>Naik<span className="value">Rp5.000</span></button>
      <button type="button" className="row" onClick={tutup}><Icon name="back" />Kembali</button>
    </div>
  </div>
</Panel>
```

## Jangan

- `bg-*`, `rounded-*`, atau `shadow-*` pada pembungkus menu, tombol, atau tulisan HUD
- `font-extrabold`, atau huruf di atas batas tabel
- Kotak dialog di tengah layar
- Tombol besar berwarna, misalnya kuning atau hijau penuh
- `backdrop-filter`, karena berat di Iris Xe
- Kanvas WebGL kedua

## Sebelum menandai selesai

1. Di 640 × 360, pastikan tulisan menu tidak menimpa karakter, mobil, atau keterangan di sudut. Kolomnya memakan hampir separuh layar di sana, jadi cacat muncul lebih dahulu di ukuran ini.
2. Bandingkan tangkapan layar dengan menu yang sudah ada, di 1280 × 720 dan layar sentuh 844 × 390 serta 640 × 360.
3. Periksa di siang terang dan di malam hujan; tulisannya harus terbaca di keduanya.
4. `tests/e2e/menu.spec.ts` lulus. Tes ini menolak kotak dan huruf besar di menu serta HUD. Tambahkan menu baru ke daftarnya.

## Rujukan

- [Ulasan antarmuka GTA VI, UX News](https://ux-news.com/gta-vi-ui-screenshots-navigation-feedback/): menu jeda, toko baju, peta, dan pengaturan. Gambarnya berasal dari pihak ketiga dan belum diverifikasi oleh situs itu.
- [How GTA 6's interface kept the classic Pricedown font, Creative Bloq](https://www.creativebloq.com/news/how-gta-6s-interface-kept-the-classic-pricedown-font-but-still-managed-to-feel-modern)

Yang diambil dari sana: menu daftar tegak di kiri tanpa kotak, satu sorotan terang yang memudar, benda yang dibeli tampil di dunia permainan, pengaturan sebagai baris dengan garis tipis, dan keterangan tombol kecil di sudut kanan bawah.
