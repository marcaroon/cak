# CAK!

Game menyetir dan jalan kaki 3D di browser. Kotanya dibentuk dari data OpenStreetMap Surabaya dengan skala 1:1, dan perjalanan dimulai di Jalan Tunjungan, di depan Gedung Siola.

- **Jelajah Bebas**: keliling 24 km jalan di Surabaya Pusat bersama lalu lintas yang berhenti di lampu merah. Turun kapan saja, menyapa warga, atau meminjam motor, mobil, angkot, pikap, dan bus yang terparkir. Dua puluh jenis kendaraan lewat di jalan, dari becak sampai truk.
- **Narik**: tekan J untuk mengantar makanan atau penumpang. Menyetir halus dan tepat waktu menaikkan bintang dan tip.
- **Garasi**: belanjakan hasil narik di menu jeda Jelajah Bebas untuk mengganti cat, membeli kendaraan, dan memperbaiki bodi yang penyok.
- **Kota yang bereaksi**: warga mengomel bila diserempet, jatuh lalu bangun dan marah bila tertabrak, dan sopir bisa turun dari mobilnya. Gerobak, kursi, dan rambu bisa roboh. Tanpa darah dan tanpa kematian.
- **Jam dan cuaca sungguhan**: siang, malam, dan hujan mengikuti Surabaya saat ini lewat data BMKG. Bisa juga dipilih sendiri di Pengaturan.
- **Kejar Waktu, "Hafal Surabaya?"**: 3,3 km dan 13 checkpoint lewat Majapahit dan Grahadi. Waktu terbaik dan bayangan mobilmu tersimpan di browser.

Mainkan di <https://cak-surabaya.vercel.app>. Saat dijalankan di komputer sendiri, internet hanya dipakai untuk mengambil cuaca; tanpa itu permainan memakai cuaca cerah.

## Menjalankan

Kebutuhan: Node.js 20.9 atau lebih baru (diuji dengan 22.23) dan browser dengan WebGL 2. Peta dan model siap pakai sudah ada di `public/`, jadi Python dan Blender tidak diperlukan untuk bermain.

```powershell
npm ci
npm run dev
```

Buka <http://localhost:3000>.

Untuk production build lokal, yang lebih lancar daripada mode pengembangan:

```powershell
npm run build
npm run start
```

## Kontrol

| Tombol | Di mobil | Jalan kaki |
| --- | --- | --- |
| W A S D atau panah | Gas, rem dan mundur, setir | Jalan |
| Mouse | | Lihat sekeliling |
| Shift | | Lari |
| Spasi | Rem tangan | Lompat |
| F | Turun. Bila melaju, mobil direm dahulu | Naik mobil atau pinjam kendaraan parkir |
| J | Mulai atau berhenti narik | |
| H | Klakson | |
| E | | Sapa warga atau baca keterangan gedung |
| 1 atau 2 | | Pilih jawaban saat menyapa warga |
| R | Kembali ke jalan. Di Kejar Waktu, mengulang percobaan | Datangkan mobil |
| C, M, Esc | Jarak kamera, peta besar, jeda | Sama |

Petunjuk tombol tampil di layar pemuatan dan beberapa detik di awal, lalu hilang. Daftar lengkapnya selalu ada di menu jeda.

Di layar sentuh, tombol setir ada di kiri dan pedal di kanan. Saat jalan kaki, tongkat ada di kiri dan kamera diputar dengan menggeser layar. Ponsel harus dalam posisi mendatar.

Saat berjalan kaki, dekati warga, hadap ke arahnya, lalu tekan **E** atau ketuk **Sapa**. Pilih jawaban dengan tombol **1** atau **2**. Di ponsel, ketuk jawaban di bawah takarir. Warga membalas dalam bahasa Suroboyoan disertai arti dalam bahasa Indonesia. Kamu juga bisa pergi atau menunggu delapan detik tanpa menjawab.

## Layar bersih

Aktifkan **Layar bersih** di Pengaturan dari halaman awal atau menu jeda. Minimap, kecepatan, jam, cuaca, nama jalan, petunjuk keyboard, notifikasi biasa, dan FPS disembunyikan. Peta besar (M), kontrol sentuh, peringatan, percakapan, pesanan, dan waktu lomba tetap tersedia. Pengaturan ini tersimpan di browser. Panduan GPS di jalan bisa dimatikan terpisah.

## Karakter dan pakaian

Buka **Jeda** lalu **Karakter** di Jelajah Bebas atau Kejar Waktu. Karaktermu berdiri di jalan, di tempat kamu berhenti. Pilih satu dari delapan karakter dengan tombol sebelumnya dan berikutnya. Geser karakternya untuk memutar, atau tekan **Putar** untuk melihat bagian belakang. Semua menu bisa dijalankan dengan Tab, panah, dan Enter, atau diketuk langsung.

Setiap karakter punya potongan pakaian sendiri dengan enam pilihan tampilan. **Pakai** menerapkan pilihan secara gratis dan menyimpannya di browser. **Kembali** membatalkan pratinjau. Jika penyimpanan ditolak, perubahan hanya berlaku selama sesi itu.

## Garasi

Buka **Jeda** lalu **Garasi** di Jelajah Bebas. Kendaraan yang kamu bawa diperlihatkan di jalan, jadi cat barunya langsung terlihat. Saldo berasal dari semua penghasilan narik, termasuk tip dan pesanan lama, dikurangi belanja. Uang hanya berlaku di dalam game.

- Hijau gratis. Lima warna lainnya masing-masing Rp50.000. Warna yang dibeli langsung terpasang pada kendaraan milikmu dan bisa dipakai lagi secara gratis.
- Delapan kendaraan bisa dibeli, dari motor bebek Rp120.000 sampai truk boks Rp600.000. Beli sekali, lalu pilih **Datangkan**. Menu menampilkan arah dan jarak dari posisimu. Kembali ke permainan, turun, dekati kendaraan dan tekan F atau ketuk tombol naik.
- Penyok dan lampu pecah di kendaraan milikmu tersimpan sampai diperbaiki. Baris **Ketok magic** muncul bila ada yang penyok, dan ongkosnya mengikuti jumlah serta dalamnya bekas.
- Kendaraan milikmu tetap ada saat ditinggal jauh. Jika tepi jalan penuh, pindah tempat dan panggil lagi. Kendaraan pinjaman tetap dikembalikan jika ditinggal lebih dari 140 m.
- Pilihan cat, belanja, dan kendaraan terakhir yang dipanggil tersimpan di browser pada alamat dan port yang sama. Saat dimuat ulang, kamu mulai di Suro. Kendaraan yang dipanggil disiapkan lagi di tepi jalan setelah modelnya siap jika ada tempat. Kejar Waktu hanya memakai hatchback Suro dengan fisika bawaan.

## Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm test` | Tes unit, termasuk mobil menyelesaikan rute di peta asli |
| `npm run test:e2e` | Tes browser di atas production build. Jalankan `npm run build` dahulu; perlu Google Chrome |
| `npm run perf` | Ukur FPS dan ukuran unduhan. Server produksi harus aktif di port 3100 atau tentukan alamat dengan `--url` |
| `npm run map:build` | Bangun ulang peta dari snapshot OSM |
| `npm run map:validate` | Periksa peta terhadap data sumber |
| `npm run map:test` | Tes pipeline peta. Bila venv belum aktif: `tools/map/.venv/Scripts/python -m pytest tools/map/tests -q` |
| `npm run models:build` | Bangun ulang semua kendaraan dan gedung ikonik dengan Blender |
| `npm run models:people` | Bangun ulang orang dan animasinya dari berkas sumber Rocketbox |

Playwright memakai port 3100 secara bawaan dan memakai ulang server yang sudah berjalan. Pilih port kosong untuk menguji build dari worktree ini. Contoh berikut memakai PowerShell.

```powershell
npm run build
$env:E2E_PORT = "3191"
npm run test:e2e
Remove-Item Env:E2E_PORT
```

Contoh mengukur performa di PowerShell, dengan server di satu terminal:

```powershell
npx next start -p 3100
```

dan pengukuran di terminal lain:

```powershell
npm run perf -- --quality medium --time night --weather rain --seconds 32
```

## Membangun ulang peta

Hanya perlu bila `tools/map/config.json`, snapshot, atau kode pipeline berubah. Diuji dengan Python 3.12.

```powershell
py -3.12 -m venv tools/map/.venv
tools/map/.venv/Scripts/python -m pip install -r tools/map/requirements.lock.txt
npm run map:build
npm run map:validate
```

Data masukan ada di `tools/map/raw/tunjungan.osm.json`. Cara mengganti snapshot dijelaskan di [docs/MAP-DATA.md](docs/MAP-DATA.md).

Model dibuat dengan Blender 5.3 lewat skrip di `tools/models`. Bila Blender tidak ditemukan otomatis, isi `BLENDER_PATH`:

```powershell
$env:BLENDER_PATH = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
npm run models:build
```

Berkas sumber orang berukuran 520 MB dan tidak ikut dalam proyek kecuali di komputer yang sudah mengunduhnya. Daftarnya ada di [docs/CREDITS.md](docs/CREDITS.md). Hasil jadinya, 6 MB, sudah ada di `public/models/people`.

## Susunan kode

| Lokasi | Isi |
| --- | --- |
| `src/app` | Halaman awal, `/play`, `/kredit`, dan `/api/cuaca` yang mengambil data BMKG |
| `src/components` | Menu, HUD, peta, kontrol sentuh |
| `src/stores` | Status permainan dan pengaturan |
| `src/game/core` | Sesi permainan, langkah tetap, masukan, aset |
| `src/game/vehicle` | Fisika mobil dan motor, transmisi, garasi, kamera, titik aman |
| `src/game/traffic` | Lajur, lampu lalu lintas, kendaraan warga dan yang parkir |
| `src/game/jobs` | Aturan narik, catatan pendapatan, kalimat penumpang |
| `src/game/progress` | Harga, saldo, cat, kepemilikan dan pencarian tempat parkir |
| `src/game/env` | Jam, posisi matahari, cuaca, warna langit |
| `src/game/audio` | Mesin, klakson, dan suara kota: rekaman CC0 di `public/audio`, dilengkapi suara buatan kode |
| `src/game/people` | Jalan kaki, naik turun mobil, animasi, warga, percakapan |
| `src/game/world` | Streaming chunk, penyaring yang terlihat, geometri, cahaya kota, langit, batas peta |
| `src/game/geo` | Proyeksi, graf jalan, pencari rute, pembaca peta |
| `src/game/modes` | Checkpoint, Kejar Waktu, ghost, rekor |
| `src/game/view` | Komponen React Three Fiber |
| `tools` | Pipeline peta, model Blender, pengukur performa |

`src/game/core/GameSession.ts` adalah titik masuk terbaik untuk memahami alurnya. Kelas itu memegang seluruh keadaan per frame, sedangkan React hanya menerima ringkasan sepuluh kali per detik.

Membuka `/play?uji` mengaktifkan `window.__surabaya` untuk pemeriksaan di konsol, misalnya `__surabaya.autopilot()`.

## Dokumen lain

- [docs/MAP-DATA.md](docs/MAP-DATA.md): asal data, aturan perkiraan, kewajiban ODbL
- [docs/VALIDATION.md](docs/VALIDATION.md): hasil tes, akurasi, performa, dan yang belum diuji
- [docs/CREDITS.md](docs/CREDITS.md): kredit dan lisensi
- [docs/ROADMAP.md](docs/ROADMAP.md): rekomendasi dan urutan pengembangan sebelum peta diperluas
- [docs/HANDOFF.md](docs/HANDOFF.md): status terakhir, jebakan, dan langkah berikutnya
- [docs/PEMBAGIAN-TUGAS.md](docs/PEMBAGIAN-TUGAS.md): papan tugas Claude dan Codex, batas berkas, dan syarat selesai
- [docs/PROMPT-CODEX.md](docs/PROMPT-CODEX.md): prompt untuk Codex
