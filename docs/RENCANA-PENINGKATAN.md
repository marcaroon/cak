# Rencana peningkatan K12 sampai K17

Ditulis 24 Desember 2026 dari permintaan pemilik: kota semirip mungkin dengan Surabaya asli, kendaraan dan warga lebih beragam, dan jalan kaki yang lebih hidup. **Status: disetujui pemilik pada 24 Desember 2026.** Keenam sesi berjalan bersamaan, dan semua tesnya bergantian. Wilayah peta tidak bertambah.

## Keadaan sekarang, hasil pemeriksaan

| Hal | Temuan |
| --- | --- |
| Tinggi gedung | 281 dari 11.107 gedung punya tinggi dari sumber. Sisanya taksiran dari luas denah |
| Tunjungan Plaza | Satu balok 28 m. Menara Tunjungan Plaza 5 (201 m) dan One Icon (198,2 m) tidak ada, jadi siluet kota salah. Sumber tingginya [CTBUH](https://www.skyscrapercenter.com/city/surabaya/buildings) dan [GoodStats](https://goodstats.id/article/10-gedung-pencakar-langit-tertinggi-di-surabaya-ZZScb) |
| Tempat terkenal | Hanya Tunjungan, Siola, dan Majapahit yang dibuat khusus. Grahadi tampil seperti gudang, Balai Kota seperti ruko, dan halamannya tanah kosong. 45 tempat bernama masih memakai fasad umum |
| Gang | 19,1 km, jarak antardinding umumnya 3 sampai 6 m. Rumahnya kotak polos tanpa teras, motor, tanaman, kabel, atau gapura |
| Kendaraan | Enam jenis. Lalu lintas dekat memakai sekitar 2.300 sampai 3.900 segitiga per kendaraan |
| Warga | Tujuh model dan sembilan gerakan. Pustaka yang sama menyediakan 257 gerakan, jadi kakunya bisa diperbaiki |
| Pemain | Berjalan, lari, lompat, menyapa, dan naik-turun kendaraan. Duduk hanya di kursi mobil |

## Enam sesi

Poin 1 dan 5 dari pemilik dipecah menjadi tiga: gedung, gang, dan jalan. Gangnya terlalu besar untuk digabung, dan pembagian ini membuat berkas tiap sesi tidak bertabrakan.

### K12. Lokasi asli dan tinggi gedung (poin 1)

Cabang `claude/k12-lokasi-asli`.

1. Tinggi gedung dari data terbuka. Calon utamanya Google Open Buildings 2.5D Temporal (CC BY 4.0, mencakup Indonesia). Menara diperiksa satu per satu dengan sumber lain, dan tiap gedung menyimpan asal tingginya.
2. Siluet kota: menara Tunjungan Plaza termasuk Tunjungan Plaza 5 dan One Icon, Sheraton, Sinarmas, dan hotel tinggi di Embong Malang dan Basuki Rahmat.
3. Tempat khas tahap pertama: Tunjungan Plaza, Grahadi, Balai Kota dan Taman Surya, Balai Pemuda dan Alun-Alun, Monumen Bambu Runcing, dan Pasar Genteng.
4. Tahap kedua: BG Junction, Pasar Blauran, Pasar Tunjungan, Tunjungan Electronic Centre, DoubleTree, JW Marriott, Kantor Pos, Masjid Peneleh, dan sisa sisi barat Tunjungan.
5. Gedung umum menurut jenisnya: sekolah, masjid, gereja, pasar, hotel, kantor pemerintah, bank, dealer, dan minimarket punya bentuk sendiri. Bagian ini ikut otomatis ke wilayah baru.

Berkas: `buildings.py`, bagian gedung di `config.json`, `tools/models/facades*.py`, `landmarks.py`, `Landmarks.ts`, dan fasad selain rumah.
Selesai bila: gedung tanpa sumber tinggi di bawah 10%, enam tempat pertama dikenali dari foto berdampingan, dan 60 FPS tetap tercapai.

### K13. Kampung dan gang (poin 1 dan 5)

Cabang `claude/k13-kampung`.

1. Rumah kampung: teras beratap, pagar rendah, tembok keramik, kusen berwarna, tandon air, kanopi seng, genting dan asbes campur, dan lantai dua tambahan.
2. Isi gang: motor parkir berderet, pot dan kaleng tanaman, jemuran, kursi plastik, sangkar burung, meteran listrik, kabel rendah, selokan bertutup, polisi tidur, dan tanda "kendaraan harap turun".
3. Gapura di mulut gang dengan nama kampung, pos kamling, warung rumahan, musala, dan makam Peneleh.
4. Celah kosong di antara rumah ditutup, supaya gang tidak menyambung ke lapangan semen.
5. Tiga watak yang berbeda: kampung tua Peneleh, kampung padat Kedungdoro dan Plemahan, dan jalan perumahan Ketabang.

Berkas: berkas baru `tools/map/sbymap/alleys.py` dan `src/game/world/alleyProps.ts`, serta lapisan fasad rumah.
Selesai bila: enam gang yang difoto untuk rencana ini terlihat penuh dari tinggi mata, masih bisa dilalui motor, dan 60 FPS tetap tercapai.

### K14. Kendaraan (poin 2)

Cabang `claude/k14-kendaraan`.

1. Dari 6 menjadi sekitar 16 jenis: mobil kota, sedan, taksi, SUV, minibus, truk boks, truk bak, bus kota merah, angkot dengan warna trayek, motor bebek, motor sport, motor listrik, ojek berboks, becak, dan sepeda. Ambulans lewat sebagai lalu lintas biasa.
2. Detail: celah pintu, lampu berlapis, kabin dan sopir yang terlihat, pelek berbeda, spion, wiper, kolong, stiker, debu, muatan, dan pelat L yang sesuai.
3. Warna dan jenis mengikuti yang umum di jalan Surabaya, dan berbeda menurut kelas jalan.
4. Mobil kota, sedan, SUV, motor bebek, dan truk boks bisa dikendarai, dengan rasa setir masing-masing.

Bentuknya orisinal tanpa merek. Berkas: `tools/models/cars.py`, `carkit.py`, `motor.py`, `src/game/vehicle`, `src/game/traffic`, `FleetView.ts`, `RiderView.ts`, `paints.ts`.
Selesai bila: tiap jenis difoto dari dekat dan jauh, tes berkendara lama tetap lulus, dan 60 FPS tetap tercapai.

### K15. Kegiatan warga (poin 3)

Cabang `claude/k15-warga`.

1. Sekitar 30 gerakan baru dan peralihan yang halus: menelepon, minum, mengobrol dengan gerak tangan, tertawa, menunggu, membawa tas, berpayung, dan duduk di meja.
2. Kegiatan menurut tempat dan jam: berangkat kerja, pulang sekolah, belanja di pasar, nongkrong di warkop, menuju masjid, antre, berteduh saat hujan, dan berfoto di Tunjungan.
3. Orang yang bekerja: penjual melayani pembeli, juru parkir, satpam, penyapu jalan, dan pengemudi ojek yang menunggu pesanan.
4. Rombongan berjalan bersama, menyeberang di zebra cross, saling memberi jalan, dan bereaksi terhadap klakson, hujan, dan pemain.
5. Enam model warga tambahan.

Berkas: `Pedestrians.ts` (dipecah menurut kegiatan), `SidewalkNet.ts`, `CrowdView.ts`, `tools/models/people.py`.
Selesai bila: berdiri lima menit di empat tempat pada pagi, siang, dan malam memperlihatkan kegiatan yang berbeda, dan reaksi K11 tetap lulus tes.

### K16. Gerak dan interaksi pemain (poin 4)

Cabang `claude/k16-pemain`.

1. Gerak: mulai, berhenti, dan berbalik dengan animasi sendiri, lari cepat, melangkahi pagar rendah, jongkok, dan langkah yang menyesuaikan tangga serta trotoar.
2. Satu tombol interaksi yang menyesuaikan keadaan: duduk di bangku dan warkop, membeli dan memakan jajanan dengan saldo narik, bersandar, dan membuka ponsel.
3. Ponsel: memotret kota, swafoto, peta, dan pesanan narik.
4. Menyapa dengan beberapa sikap, ramah atau ketus, dan warga menanggapi sesuai sikap itu.
5. Naik becak dan angkot sebagai penumpang, dan bermain basket di lapangan yang memang ada di data peta.

Tanpa senjata dan tanpa kekerasan. Berkas: `OnFoot.ts`, `Walker.ts`, `FootCamera.ts`, `PlayerView.ts`, berkas baru `src/game/people/acts`, dan sedikit HUD menurut `docs/PANDUAN-TAMPILAN.md`.
Selesai bila: setiap interaksi dicoba dengan papan ketik dan layar sentuh, dan kamera tetap tenang.

### K17. Ukuran jalan dan detail kecil (poin 5)

Cabang `claude/k17-ukuran-detail`.

1. Satu tabel ukuran beserta sumbernya untuk lajur, trotoar, kerb, marka, zebra cross, rambu, tiang, lampu, halte, pohon, pintu, dan pagar. Tes menjaga supaya ukurannya tidak berubah diam-diam.
2. Trotoar 23 jalan utama ditentukan satu per satu, bukan memakai ukuran bawaan.
3. Taman sungguhan: Taman Apsari, Taman Prestasi, Taman Ekspresi, dan median jalan. Tanah kosong di depan gedung dirapikan.
4. Papan nama jalan, pos polisi, tutup got, tambalan aspal, genangan, daun gugur, burung, asap knalpot, dan debu.
5. Hamparan kerb yang salah di dekat Plemahan Besar diperbaiki.

Berkas: `roads.py`, `surfaces.py`, `markings.py`, `props.py`, `furniture.ts`, `propGeometry.ts`, `surfaceTextures.ts`.
Selesai bila: semua ukuran di tabel punya sumber atau ditandai taksiran, `map:validate` lulus, dan 60 FPS tetap tercapai.

## Pembagian berkas

Keenam sesi berjalan bersamaan, jadi setiap berkas punya satu pemegang. Di berkas milik sesi lain, ubah hanya baris yang benar-benar perlu, dan catat di laporan akhir.

| Sesi | Pemegang |
| --- | --- |
| K12 | `tools/map/sbymap/buildings.py`, bagian `landmarks` dan `facades` di `config.json`, `tools/models/facades.py`, `facade_kit.py`, `landmarks.py`, `Landmarks.ts`, lapisan fasad selain rumah |
| K13 | `tools/map/sbymap/yards.py`, `yardProps.ts`, berkas baru `alleys.py` dan `alleyProps.ts`, lapisan fasad rumah |
| K14 | `tools/models/cars.py`, `carkit.py`, `motor.py`, `src/game/vehicle`, `src/game/traffic`, `FleetView.ts`, `RiderView.ts`, `CarModel.ts`, `paints.ts` |
| K15 | `Pedestrians.ts`, `SidewalkNet.ts`, `temper.ts`, `CrowdView.ts`, `PhoneView.ts`, `clips.bin`, dan model warga |
| K16 | `OnFoot.ts`, `Walker.ts`, `FootCamera.ts`, `PlayerView.ts`, `PersonRig.ts`, `Footing.ts`, berkas baru `src/game/people/acts` dan `clips-player.bin`, `InputManager.ts`, petunjuk interaksi di HUD |
| K17 | `tools/map/sbymap/roads.py`, `surfaces.py`, `markings.py`, `props.py`, `furniture.ts`, `propGeometry.ts`, `surfaceTextures.ts`, `SignalView.ts` |

- Berkas yang dipakai bersama: `GameSession.ts`, `GameWorld.tsx`, `chunkGeometry.ts`, `layers.ts`, `materials.ts`, `facadeTextures.ts`, dan `tools/models/people.py`. Tulis logika baru di berkas sendiri, lalu panggil dengan sesedikit mungkin baris.
- Nomor lapisan dan jenis perabot baru ditambahkan di ujung. Bila dua sesi memakai nomor yang sama, sesi yang digabung belakangan menggeser miliknya.
- K15 dan K16 menyimpan gerakan di berkas klip yang berbeda, supaya tidak saling menimpa.

## Tes bergantian

Pemilik meminta tes dijalankan bergantian dan berurutan. Laptop pengembangan punya 4 inti dan RAM 16 GB, dan tes browser pernah gagal karena berjalan bersamaan dengan tes lain.

- **Semua** tes, percobaan di browser, `build`, `perf`, pembangunan peta, Blender, dan `npm ci` dijalankan lewat `node tools/giliran.mjs <perintah>`. Antreannya berlaku untuk semua worktree, urut menurut waktu mendaftar.
- Gabungkan pemeriksaan ringan dalam satu giliran, misalnya `node tools/giliran.mjs "npm run lint && npm run typecheck && npm test"`.
- Jangan menahan antrean: server pengembangan yang dibiarkan menyala tidak boleh dijalankan di dalam giliran. Percobaan di browser memakai skrip yang menyalakan server, memotret, lalu mematikannya.
- Selama mengerjakan, jalankan tes yang terkait saja. Rangkaian lengkap, termasuk tes browser, dijalankan di akhir.
- Menunggu giliran bisa lama. Jalankan di latar belakang, dan lanjutkan menulis kode sambil menunggu.
- `node tools/giliran.mjs --daftar` menunjukkan siapa yang berjalan dan menunggu.

## Aturan untuk semua sesi

- Satu sesi, satu worktree, satu cabang dari `master`. Commit hanya di cabang sendiri. Penggabungan satu per satu setelah pemilik setuju. Jangan push.
- Port tes: K12 memakai `E2E_PORT=3112`, K13 memakai 3113, dan seterusnya sampai 3117. Port 3000 milik pemilik.
- Worktree baru tidak memuat sumber besar. Pakai yang ada di folder utama, dan jangan mengubah atau menghapus isinya:
  - Peta: `D:/Personal/Project/surabaya-drive/tools/map/.venv/Scripts/python.exe tools/map/build_map.py`
  - Orang: `MODEL_SOURCE=D:/Personal/Project/surabaya-drive/tools/models/source` sebelum perintah Blender
- K12, K13, dan K17 sama-sama membangun ulang `public/maps`. Pakai versi `<versi lama>-k12`, `-k13`, dan `-k17` di cabang masing-masing. Saat penggabungan, peta dibangun ulang dengan satu nomor baru; berkasnya tidak digabung dengan tangan.
- Setiap peningkatan dicatat di `tools/map/expansion/<id>.json`, misalnya `k12.json`, supaya masuk daftar kerja perluasan peta. `docs/PERLUASAN-PETA.md` dibuat ulang saat penggabungan.
- Papan tugas, `HANDOFF.md`, dan `VALIDATION.md` hanya ditambah di bagian sesinya sendiri.
- Google Street View tidak dipakai. Rujukannya foto berlisensi terbuka dan data yang bisa disebut sumbernya.
- Merek usaha tetap rekaan. Nama gedung dan tempat umum boleh asli.

## Unduhan yang memerlukan izin pemilik

Tiap sesi meminta izin sendiri sebelum mengunduh.

| Sesi | Berkas | Sumber | Ukuran |
| --- | --- | --- | --- |
| K12 | Tinggi gedung untuk wilayah peta | Google Open Buildings 2.5D Temporal | Belum diketahui, diperiksa di awal sesi |
| K15 | Sekitar 58 berkas gerakan warga | Microsoft Rocketbox, MIT | 232 MB |
| K15 | Enam model warga | Microsoft Rocketbox, MIT | 80 sampai 110 MB per model |
| K16 | 23 berkas gerakan pemain | Microsoft Rocketbox, MIT | 38 MB |

Berkas mentah disimpan di `tools/models/source`, di luar Git. Yang dikirim ke pemain hanya hasil olahannya.
