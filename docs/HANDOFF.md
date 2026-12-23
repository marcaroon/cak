# Serah terima

**Tanggal:** 23 Desember 2026
**Tahap:** MVP selesai, ditambah turun dari mobil, warga, lalu lintas, motor dan kendaraan pinjaman, jam dan cuaca sungguhan, detail jalan, narik, suara kota, dan Garasi. Bisa dimainkan secara lokal. Kelima tahap di bagian 10 `docs/PROMPT-PUTAR-KOTA.md` sudah dikerjakan.
**Arahan pemilik:** arah permainan mendekati GTA V dan VI. Tulisan di layar harus kecil, tanpa kotak, dan di pinggir. Hanya yang terlihat kamera yang digambar. Peta belum boleh diperluas sebelum pemilik membahas `docs/ROADMAP.md`.
**Git:** C0 dan C1 selesai di `codex/c1-garasi` dalam worktree `../surabaya-drive-codex`. Belum digabung ke `master`. Repo lokal tanpa remote. Claude dan Codex memakai worktree dan cabang sendiri. Jangan push.
**Pembagian kerja:** papan tugas, batas berkas, dan syarat selesai ada di `docs/PEMBAGIAN-TUGAS.md`. Rincian C0 dan C1 ada di `docs/PROMPT-CODEX.md`.

Pedoman utama tetap `docs/PROMPT-PUTAR-KOTA.md`. Nama proyek di dokumen itu sudah diganti pemilik menjadi **Surabaya Drive**.

## Yang bekerja

| Fitur | Berkas utama |
| --- | --- |
| Fisika mobil, transmisi otomatis, drift | `src/game/vehicle/VehicleSim.ts`, `Drivetrain.ts`, `config.ts` |
| Alur per frame, jeda, pemulihan, mode | `src/game/core/GameSession.ts` |
| Streaming chunk dan collider | `src/game/world/ChunkStreamer.ts`, `chunkGeometry.ts`, `chunkColliders.ts` |
| Tampilan jalan, fasad, langit | `src/game/world/materials.ts`, `textures.ts`, `sky.ts` |
| Kejar Waktu, checkpoint, GPS | `src/game/modes/TimeTrial.ts`, `gates.ts`, `RouteTracker.ts` |
| Rekor dan ghost lokal | `src/game/modes/records.ts`, `ghost.ts` |
| Halaman awal, HUD, peta, sentuh | `src/components` |
| Turun, jalan, naik mobil | `src/game/people/OnFoot.ts`, `Walker.ts`, `FootCamera.ts` |
| Warga di trotoar dan percakapan | `src/game/people/SidewalkNet.ts`, `Pedestrians.ts`, `dialog.ts` |
| Animasi orang | `src/game/people/PersonRig.ts`, `motion.ts`, `limbIk.ts`, `src/game/view/PlayerView.ts` |
| Lalu lintas, lampu merah, kendaraan parkir | `src/game/traffic/Traffic.ts`, `LaneNet.ts`, `Signals.ts`, `src/game/view/FleetView.ts` |
| Motor dan kendaraan pinjaman | `src/game/vehicle/Garage.ts`, `config.ts` |
| Jam, matahari, cuaca BMKG | `src/game/env`, `src/lib/weather.ts`, `src/app/api/cuaca/route.ts` |
| Cahaya lampu kota, aspal basah, hujan | `src/game/world/CityLight.ts`, `src/game/view/Daylight.ts`, `Rain.ts` |
| Perabot jalan, kabel, papan, reklame | `src/game/world/furniture.ts`, `chunkGeometry.ts`, `textures.ts` |
| Narik: pesanan, rute, bintang | `src/game/jobs/Jobs.ts`, `src/game/geo/Navigator.ts`, `src/game/view/JobView.ts` |
| Garasi dan saldo hasil narik | `src/game/progress/wallet.ts`, `roadside.ts`, `src/components/play/GarageMenu.tsx` |
| Suara kota | `src/game/audio/CityAudio.ts`, `GameAudio.ts` |
| Penyaring yang terlihat kamera | `src/game/world/Visibility.ts`, `cells.ts`, `Scatter.ts` |
| Petunjuk tombol yang hilang sendiri | `src/components/play/Coach.tsx`, `Controls.tsx` |
| Pipeline peta | `tools/map/build_map.py`, `tools/map/sbymap` |
| Model kendaraan, Siola, Majapahit, orang | `tools/models` |

## Menjalankan dan menguji

Perintah lengkap ada di README. Hasil terakhir:

| Perintah | Hasil |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Bersih |
| `npm test` | 143 lulus |
| `tools/map/.venv/Scripts/python -m pytest tools/map/tests -q` | 10 lulus sebelum C0, pipeline tidak berubah |
| `npm run map:validate` | 19 lulus sebelum C0, peta tidak berubah |
| `npm run build` | Berhasil |
| `npm run test:e2e` | 23 lulus di tiap port, 3100 dan 3191 (C1) |
| `npm run perf` | C1, sedang siang 1080p, Iris Xe, 65 detik, median 59,88 FPS dan P95 16,9 ms |

Rincian dan batasnya di `docs/VALIDATION.md`.

## Peta

- Snapshot OSM 2026-12-23T03:33:21Z, versi peta `2026.12.23-2`, origin 691787 E 9197584 N (EPSG:32749).
- Diimpor 4,02 km², dapat dimainkan 2,83 km² dengan 24,2 km jalan inti.
- Akurasi absolut belum terverifikasi.
- Perkiraan: tinggi 10.829 dari 11.108 gedung, lebar sebagian jalan, waktu lampu merah, dan semua trotoar, marka, pohon, perabot jalan, serta lampu jalan. Medan datar. Aturannya di `docs/MAP-DATA.md`.

## Keputusan dan alasannya

- **World Rapier dilangkahkan manual**, satu langkah 1/60 detik per langkah simulasi. Dengan begitu mobil, checkpoint, dan rekaman ghost selalu sinkron pada FPS berapa pun.
- **React hanya menerima ringkasan 10 kali per detik.** Keadaan per frame ada di `GameSession`.
- **Geometri dibentuk di Web Worker dari data ringkas**, bukan GLB per chunk. Peta jadi 1,24 MB dengan gzip dan tampilan bisa diubah tanpa membangun ulang peta.
- **Chunk dipecah menjadi petak 64 m yang berbagi buffer.** Tiap frame, tembok gedung membentuk garis langit per kolom layar, lalu petak, pohon, lampu, kendaraan, dan warga yang tertutup dilewati. Dihitung di CPU pada frame yang sama, jadi tidak ada benda yang terlambat muncul seperti pada occlusion query GPU. `__surabaya.view.everything = true` mematikannya untuk perbandingan.
- **Gladi bersih shader.** Warga dan kendaraan digambar sekali di balik layar sebelum muncul (`rehearse` di `GameWorld.tsx`). Tanpa itu ada sendatan lebih dari 100 ms di detik-detik awal.
- **Cuaca lewat server sendiri** (`/api/cuaca`) dengan cache 30 menit, karena BMKG membatasi jumlah permintaan. Kejar Waktu selalu kering supaya rekor adil.
- **Kendaraan yang sedang dikemudikan warga tidak bisa direbut.** Hanya yang parkir yang bisa dipinjam.
- **Merek di reklame, gerobak, dan toko adalah rekaan.**
- **Tekstur kota dan suara dibuat saat runtime.** Tidak ada urusan lisensi dan unduhan tetap kecil.
- **Orang memakai Microsoft Rocketbox (MIT)**, bukan model buatan sendiri, atas permintaan pemilik. Semua avatar memakai rangka yang sama sehingga satu berkas animasi melayani semuanya.
- **Kecepatan klip mengikuti kecepatan badan** agar kaki tidak meluncur. Waktu animasi diatur oleh `PersonRig`, bukan oleh `AnimationMixer`.
- **Warga bukan benda fisika.** Mereka bergerak di jalur trotoar, memakai sinar untuk tanah dan rintangan, serta selalu didorong keluar dari badan mobil. Tidak ada tabrakan dengan orang.
- **Kunci kursor dimatikan di layar sentuh** karena mengacaukan penangkapan jari.
- **Drei, GeoPandas, dan Osmium tidak dipakai** walaupun disebut di pedoman, karena belum ada bagian yang membutuhkannya.
- **Garasi hanya di Jelajah Bebas.** Saldo dihitung dari `surabaya-drive:narik` dikurangi harga yang dibayar di `surabaya-drive:garasi`. Ubah harga di `src/game/progress/wallet.ts`. Kunci lama tetap sama. Penyimpanan mengikuti origin browser, termasuk port.
- **Pemain selalu mulai di hatchback.** Pilihan cat diterapkan langsung. Kendaraan terakhir yang dipanggil dicoba diparkir lagi saat model siap di Jelajah Bebas. Posisi persis tidak disimpan. Tombol Datangkan mencari tempat hingga 40 m dengan ruang maju 4 m dan tidak memindahkan pemain. `Ride.seed === null` menandai kendaraan milik sendiri.
- **Rekor dikunci pada rute, versi peta, dan konfigurasi mobil.** Mengubah fisika di `config.ts` berarti versi konfigurasinya juga harus dinaikkan.

## Risiko dan kendala

- Harga Garasi adalah perkiraan awal. Belum ada uji keseimbangan dengan pemain.
- Saat mencoba dengan respons cuaca tiruan `{}`, dunia 3D hitam. Gunakan laporan lengkap dari `steady`. Kasus JSON valid dengan kolom hilang belum ditangani modul cuaca.
- Prakiraan BMKG berlaku per tiga jam untuk satu kelurahan, jadi hujan di game bisa berbeda dari yang sedang turun di jalan.
- Rasa kemudi, suara, ponsel fisik, serta browser selain Chrome belum diuji.
- Layanan WMI di komputer pengembangan ini macet. Akibatnya `taskkill` dan `tasklist` menggantung, dan Playwright bisa berhenti lama setelah tes selesai. Jalankan `npx next start -p 3100` sendiri sebelum `npm run test:e2e`; restart Windows kemungkinan memperbaikinya. `tools/models/shim` ada untuk mengakali masalah yang sama di Blender.
- Blender di komputer ini hanya bisa dijalankan lewat `tools/models/run-blender.mjs`; dipanggil langsung, ia menggantung karena WMI.
- Dua blok bertanda `BEGIN:nextjs` di `AGENTS.md` ditulis ulang oleh `next dev`. Aturan proyek ditulis di luar blok itu.
- `npm run map:test` memakai Python sistem, yang di komputer ini tidak punya pytest. Pakai perintah venv di atas.
- `public/maps` berlisensi ODbL dan harus tetap tersedia bila game dipublikasikan.

## Jebakan yang sudah pernah kena

- **Build lama di port tes.** Pilih `E2E_PORT` yang kosong (bawaan 3100), lalu sesuaikan `--url` untuk pengukuran. Playwright dan `npm run perf` memakai server yang sudah berjalan. Sesudah `npm run build`, hentikan server lama dan jalankan lagi, atau hasilnya milik build sebelumnya.
- **Tombol sentuh.** Browser tidak mengirim `click` untuk jari kedua selama jari lain menahan gas atau tongkat. Pakai `tapping` di `src/components/play/Hud.tsx`, bukan `onClick` saja.
- **Simulasi sentuh di tes.** `touchEnd` pada `Input.dispatchTouchEvent` diisi titik yang diangkat, bukan titik yang masih menempel.
- **Tes browser bersamaan.** Tiga browser sekaligus di kualitas sedang pernah gagal dengan `ERR_INSUFFICIENT_RESOURCES`. Karena itu `openPlay` memakai kualitas rendah.
- **Cuaca di tes.** Selalu tiruan lewat `steady`, supaya hasil tidak bergantung pada cuaca dan jam sungguhan.
- **Model yang baru muncul.** Benda dengan shader baru harus lewat `rehearse` di `GameWorld.tsx`. Tanpa itu permainan tersendat lebih dari 100 ms.
- **Benda baru di kota.** Harus ikut disaring lewat `Visibility`, dan bayangannya tetap dihitung walaupun bendanya di luar layar.
- **Versi peta.** Menaikkannya mengosongkan rekor Kejar Waktu, karena rekor dikunci pada versi itu.

Untuk memeriksa keadaan game, buka `/play?uji` lalu pakai `window.__surabaya` di konsol. Isinya antara lain `session`, `streamer`, `view`, `useGame`, `useSettings`, dan `autopilot()`.

## Langkah berikutnya

1. **Codex:** tunggu arahan pemilik sebelum memulai C2 atau C3.
2. **Claude: K1**, fasad Tunjungan yang bisa dikenali.
3. **Pemilik:** jalankan `npm run build` lalu `npm run start`, setir mobil dan motor sekitar 10 menit, dan selesaikan satu pesanan makanan serta satu penumpang. Catat keluhan tentang setir, rem, kamera, kepadatan lalu lintas, dan suara. Buka juga dari ponsel di Wi-Fi yang sama dengan "Tampilkan FPS" menyala. Hasilnya menjadi bahan K5 dan K6.

Urutan lengkap ada di `docs/PEMBAGIAN-TUGAS.md`, dan alasannya di `docs/ROADMAP.md`.
