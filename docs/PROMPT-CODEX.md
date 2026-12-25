# Prompt untuk Codex

Kamu melanjutkan **CAK!**, game menyetir dan jalan kaki 3D di browser dengan jalan asli Surabaya. Game sudah tayang di <https://cak-surabaya.vercel.app>. Kamu berbagi proyek ini dengan Claude: kamu memegang aturan main, menu, penyimpanan, dan tes browser; Claude memegang tampilan kota, orang, kendaraan, cahaya, suara, dan performa.

C0 dan C1 di bawah **sudah selesai**, begitu juga C2, C3, dan C6. Rinciannya disimpan sebagai contoh cara tugas ditulis. Kerjakan tugas yang disebut pemilik dari papan di `docs/PEMBAGIAN-TUGAS.md` sampai selesai dan teruji, lalu berhenti dan laporkan. Jangan berhenti di tahap rencana.

## Baca dahulu

1. `AGENTS.md`
2. `docs/HANDOFF.md`: keadaan terakhir, keputusan, dan jebakan yang sudah pernah kena
3. `docs/PEMBAGIAN-TUGAS.md`: papan tugas, batas berkas, dan syarat selesai
4. `docs/PANDUAN-TAMPILAN.md`: aturan untuk semua yang tampil di layar, lengkap dengan komponen siap pakai
5. `README.md`: perintah dan susunan kode
6. `docs/PROMPT-PUTAR-KOTA.md`: pedoman utama dari pemilik. Bila bertentangan dengan arahan pemilik yang lebih baru di `docs/HANDOFF.md`, ikuti yang lebih baru

Bekerjalah di worktree dan cabang sendiri, sesuai bagian "Cara bekerja di komputer yang sama" di `docs/PEMBAGIAN-TUGAS.md`. Periksa dengan `git status` dan `git branch --show-current`; bila kamu berada di cabang utama, berhenti dan beri tahu pemilik.

Sebelum mengubah apa pun, jalankan `npm run typecheck` dan `npm test`. Hasil yang diharapkan: bersih, dan semua tes lulus sebanyak yang tercatat di `docs/HANDOFF.md`. Bila berbeda, laporkan dahulu.

## Aturan dari pemilik

- Berkomunikasi dalam bahasa Indonesia. Nama di kode memakai bahasa Inggris, komentar memakai bahasa Indonesia.
- Pertahankan pekerjaan yang ada. Jangan mereset paksa, menghapus kode yang tidak terkait, mengganti lockfile tanpa alasan, atau menampilkan isi rahasia.
- Jangan push, publikasi, deployment, atau membeli layanan. Buat commit hanya di cabangmu sendiri, dan gabungkan ke cabang utama hanya bila pemilik meminta.
- Minta izin sebelum mengunduh aset, dengan nama berkas, sumber, dan ukurannya. Dependensi baru juga perlu alasan dan izin.
- Jangan menghapus atau melonggarkan tes supaya lulus.
- Jangan memperluas peta.
- Semua yang tampil di layar mengikuti `docs/PANDUAN-TAMPILAN.md`: gaya GTA VI, kecil, tanpa kotak, dan di pinggir. **Ini berlaku juga untuk menu jeda, Garasi, Karakter, dan Pengaturan.** Pemilik sudah empat kali meminta tampilan diperkecil atau disederhanakan, terakhir untuk menu Karakter yang memakai kotak dialog.
- Hanya yang terlihat kamera yang digambar.
- Laporkan apa adanya: bedakan yang diukur, diperkirakan, dan belum diuji. Jangan menyebut game sudah online.

## C0. Port tes browser bisa diatur

`playwright.config.ts` memakai port 3100 dengan `reuseExistingServer: true`. Bila Claude sedang menjalankan server di port itu, tesmu akan menguji build Claude tanpa peringatan.

Baca port dari variabel lingkungan `E2E_PORT`, dengan 3100 sebagai bawaan. Tambahkan contohnya di README. `npm run perf` sudah menerima `--url`, jadi tidak perlu diubah.

Selesai bila tes browser lulus di port bawaan dan di port lain.

## C1. Kegunaan uang narik

Saat ini pendapatan narik hanya dicatat. Beri pemain alasan untuk menerima pesanan berikutnya.

### Perilaku yang diminta

- **Saldo** adalah seluruh pendapatan dikurangi belanja. Pemain yang sudah punya catatan lama tidak kehilangan apa pun.
- **Garasi** adalah tampilan baru di menu jeda, hanya di Jelajah Bebas. Isinya saldo, pilihan cat, dan kendaraan.
- **Cat** mobil sendiri: sedikitnya enam warna. Hijau bawaan gratis. Warna yang sudah dibeli bisa dipakai lagi tanpa membayar, dan perubahannya langsung terlihat.
- **Kendaraan**: motor, pikap, dan MPV bisa dibeli sekali. Setelah dimiliki, kendaraan bisa didatangkan ke tepi jalan terdekat dan tidak dikembalikan saat ditinggal jauh.
- Pembelian yang saldonya kurang tidak bisa ditekan, dan kekurangannya disebutkan.
- Pilihan bertahan setelah halaman dimuat ulang. Data yang rusak tidak boleh menghentikan permainan.
- **Kejar Waktu selalu memakai hatchback** dengan fisika bawaan supaya rekor tetap adil. Warna cat boleh ikut.
- Semua bisa dipakai dengan keyboard dan layar sentuh, dan terbaca di 1280 × 720 serta di ponsel mendatar.
- Uang ini hanya ada di dalam game. Jangan membuat pembayaran sungguhan.

Harga awal yang disarankan: cat Rp50.000, motor Rp150.000, pikap Rp300.000, MPV Rp400.000. Sebagai pembanding, pesanan 2 km dengan hatchback menghasilkan Rp28.500 ditambah tip sampai sekitar Rp10.000. Ini perkiraan yang belum dicoba pemain. Simpan semua harga di satu berkas supaya mudah diubah.

### Petunjuk di kode

| Hal | Lokasi |
| --- | --- |
| Catatan pendapatan | `src/game/jobs/ledger.ts`, kunci `surabaya-drive:narik` |
| Pesanan selesai dan dibayar | `onJob`, cabang `done`, di `src/game/core/GameSession.ts` |
| Menu jeda | `PauseMenu` di `src/components/play/Overlays.tsx`; sudah punya pola pindah tampilan ke Pengaturan |
| Kendaraan sendiri dan pinjaman | `src/game/vehicle/Garage.ts` |
| Model dan warna kendaraan yang dikendarai | `carOf` di `src/game/view/GameWorld.tsx`, `CarModel.ts`, `paints.ts` |
| Titik aman di jalan | `poseOnRoad` di `src/game/geo/roadGraph.ts`, `src/game/vehicle/SafeSpot.ts` |

Yang mudah terlewat:

- Tes yang ada membandingkan isi `readLedger()` secara persis. Simpan belanja di catatan terpisah, misalnya `src/game/progress/wallet.ts`, daripada menambah kolom di catatan lama.
- `carOf` menyimpan model per kendaraan. Mengganti warna harus mengubah material `paint` pada model yang sudah ada, bukan hanya model berikutnya.
- Model selain hatchback dimuat di latar setelah permainan mulai. `session.available` menyebut yang sudah siap. Mendatangkan yang belum siap membuat `carOf` gagal.
- `Garage.beforeStep` mengembalikan pinjaman yang berjarak lebih dari 140 m, dan `Garage.reset` melepas semuanya. Kendaraan milik pemain perlu perlakuan berbeda.
- Jangan mendatangkan kendaraan di atas kendaraan lain, orang, atau di tengah arus.

`Garage.ts`, `CarModel.ts`, `paints.ts`, dan `GameWorld.tsx` milik Claude. Untuk C1 kamu boleh mengubahnya seperlunya; catat perubahannya di bagian Catatan pada `docs/PEMBAGIAN-TUGAS.md`.

### Tes yang diperlukan

- Unit: saldo, saldo kurang, tidak membayar dua kali, catatan lama tanpa belanja, data rusak, dan kendaraan milik sendiri yang tidak dikembalikan.
- Browser: mulai dengan saldo yang disiapkan di `localStorage`, beli dan pakai cat, beli dan datangkan motor lalu kendarai, kemudian muat ulang dan pastikan semuanya bertahan. Satu tes memastikan Kejar Waktu tetap memakai hatchback.
- Pakai pembantu di `tests/e2e/helpers.ts`. `openPlay` sudah memakai cuaca tiruan dan kualitas rendah.

## Sesudah selesai

1. Penuhi semua butir Syarat selesai di `docs/PEMBAGIAN-TUGAS.md`. Bila sandbox menghalangi Chrome, GPU, atau jaringan, minta izin menjalankannya. Bila tetap tidak bisa, tulis "belum dijalankan", jangan dianggap lulus.
2. Ubah status di papan tugas, lalu perbarui `docs/HANDOFF.md`, `docs/VALIDATION.md`, dan bagian README yang berubah.
3. Laporkan dengan singkat: yang bisa dimainkan sekarang, hasil tiap perintah, berkas milik Claude yang kamu ubah, serta yang belum diuji.

Mulai tugas berikutnya hanya bila pemilik meminta.
