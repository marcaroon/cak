# Serah terima

**Tanggal:** 25 Desember 2026
**Tahap:** MVP selesai, ditambah turun dari mobil, warga, lalu lintas, motor dan kendaraan pinjaman, jam dan cuaca sungguhan, detail jalan, narik, suara kota, Garasi, gerak orang (K2), detail kota (K8), Layar bersih (C2), pilihan jawaban warga (C3), karakter serta pakaian pemain (C6), tampilan bergaya GTA VI di semua menu (K9), kegiatan warga (K3), penyetelan berkendara dan ponsel (K5, K6), tampilan yang lebih realistis (K10), rekaman suara (K7), kota yang bereaksi terhadap tabrakan (K11), serta enam peningkatan K12 sampai K17: lokasi asli dan tinggi gedung, kampung dan gang, ragam kendaraan, kegiatan warga, gerak pemain, dan ukuran jalan serta taman. Bisa dimainkan secara lokal. Kelima tahap di bagian 10 `docs/PROMPT-PUTAR-KOTA.md` sudah dikerjakan.
**Arahan pemilik:** arah permainan mendekati GTA V dan VI. Semua yang tampil di layar, termasuk menu, mengikuti `docs/PANDUAN-TAMPILAN.md`: kecil, tanpa kotak, dan di pinggir. Hanya yang terlihat kamera yang digambar. Peta belum boleh diperluas sebelum pemilik membahas `docs/ROADMAP.md`.
**Arahan terbaru, 24 Desember 2026:** jangan menambah aturan atau fitur baru dulu; fokus pada tampilan dan UI/UX. K3, K5, K6, dan K7 boleh dilanjutkan, sedangkan K4 dan fitur lain ditahan. Sesudah itu pemilik menyetujui paket 1 "Kota Bereaksi" (K11), termasuk orang yang bisa tertabrak dan jatuh. **Tanpa darah dan tanpa kematian.** Paket 2 sampai 4 di `docs/ROADMAP.md` masih usulan.
**Peningkatan K12 sampai K17** disetujui pemilik dan digabung pada 25 Desember 2026. Rencananya di `docs/RENCANA-PENINGKATAN.md`, hasilnya di `docs/VALIDATION.md`. Belum ada permintaan berikutnya.
**Git:** K1, C0, C1, K2, K8, C2, C3, C6, K9, K3, K5, K6, K10, K7, K11, K12 sampai K17, percepatan waktu muat, dan perbaikan naik kerb sudah digabung ke `master`. Data halte K4 disimpan di `claude/k4-halte`. Cabang berikutnya dibuat dari `master`. Claude dan Codex memakai worktree dan cabang sendiri.
**Online:** sejak 25 Desember 2026 `master` ada di GitHub `marcaroon/cak` (publik) dan game tayang di <https://cak-surabaya.vercel.app> (proyek Vercel `cak-surabaya`, tim `marcaroons-projects`). Vercel tidak tersambung ke GitHub, jadi push tidak otomatis menayangkan. Menayangkan ulang: `vercel deploy --prod` dari folder utama di `master` yang bersih. Push dan deploy berikutnya tetap menunggu izin pemilik.
**Pembagian kerja:** papan tugas, batas berkas, dan syarat selesai ada di `docs/PEMBAGIAN-TUGAS.md`. Prompt untuk Codex ada di `docs/PROMPT-CODEX.md`.

Pedoman utama tetap `docs/PROMPT-PUTAR-KOTA.md`. Nama di dokumen itu sudah diganti pemilik, terakhir pada 25 Desember 2026 menjadi **CAK!**. Nama lamanya masih dipakai di kunci penyimpanan browser (`surabaya-drive:`) supaya kemajuan pemain tidak hilang, dan di nama folder proyek.

## Yang bekerja

| Fitur | Berkas utama |
| --- | --- |
| Fisika mobil, transmisi otomatis, drift | `src/game/vehicle/VehicleSim.ts`, `Drivetrain.ts`, `config.ts` |
| Alur per frame, jeda, pemulihan, mode | `src/game/core/GameSession.ts` |
| Streaming chunk dan collider | `src/game/world/ChunkStreamer.ts`, `chunkGeometry.ts`, `chunkColliders.ts` |
| Tampilan jalan, fasad, langit | `src/game/world/materials.ts`, `sky.ts` |
| Gambar tekstur kota di Web Worker | `src/game/world/cityTextures.ts`, `paint.worker.ts`, `facadeTextures.ts`, `surfaceTextures.ts`, `signArt.ts` |
| Pagar, tenda, pot, spanduk, gapura, AC, balkon, talang | `src/game/world/yardProps.ts`, `facadeDetail.ts`, `tools/map/sbymap/yards.py` |
| Rumah kampung, isi gang, dan gapura bernama (K13) | `tools/map/sbymap/alleys.py`, `src/game/world/homes.ts`, `alleyProps.ts`, `kampungTextures.ts` |
| Ukuran jalan, kerb, rambu, tiang, dan perabot (K17) | `src/game/world/streetSizes.json`, `streetSizes.ts`, `tools/map/sbymap/sizes.py`, penjelasannya `docs/UKURAN-JALAN.md` |
| Taman, median, halaman depan, dan pos polisi (K17) | `tools/map/sbymap/parks.py`, `furniture.ts` |
| Asap, debu, daun gugur, dan merpati (K17) | `src/game/view/Ambience.ts`; genangan di `materials.ts` dan `Environment.ts` |
| Kejar Waktu, checkpoint, GPS | `src/game/modes/TimeTrial.ts`, `gates.ts`, `RouteTracker.ts` |
| Rekor dan ghost lokal | `src/game/modes/records.ts`, `ghost.ts` |
| Halaman awal, HUD, peta, sentuh | `src/components`, gayanya di `src/app/globals.css` |
| Kamera menu Karakter dan Garasi | `src/game/view/Showroom.ts` |
| Akibat tabrakan: siapa jatuh, marah, turun, dan bekasnya | `src/game/core/Aftermath.ts` |
| Orang jatuh, bangun, pincang, dan memaki | `src/game/people/Ragdoll.ts`, `Tumble.ts`, `rage.ts`, `temper.ts`, `Pedestrians.ts` |
| Penyok, lampu pecah, dan ongkos perbaikan | `src/game/vehicle/Damage.ts`, `src/game/view/dents.ts`, `src/game/progress/bodywork.ts` |
| Percikan, serpihan, dan barang yang tercecer | `src/game/view/Debris.ts` |
| Gerobak, kursi, pot, rambu, dan kerucut yang bisa roboh | `src/game/world/LooseProps.ts`, `looseKinds.ts` |
| Turun, jalan, naik mobil | `src/game/people/OnFoot.ts`, `Walker.ts`, `FootCamera.ts` |
| Mulai, berhenti, berbalik, lari kencang, jongkok, melangkahi pagar | `src/game/people/Transit.ts`, `steps.ts`, `vault.ts`, `Walker.ts`, `PersonRig.ts` |
| Kegiatan jalan kaki dan satu tombol interaksi | `src/game/people/acts/Acts.ts` memilih tombolnya; `Sit`, `Lean`, `Snacking`, `Ride`, `Court`, dan `Phone` kegiatannya |
| Ponsel, foto, dan album | `acts/Phone.ts`, `src/game/view/HeldView.ts`, `takePhoto.ts`, `src/game/progress/album.ts`, `src/components/play/PhoneMenu.tsx`, `AlbumMenu.tsx` |
| Warga di trotoar dan percakapan | `src/game/people/SidewalkNet.ts`, `Pedestrians.ts`, `dialog.ts` |
| Animasi orang | `src/game/people/PersonRig.ts`, `motion.ts`, `limbIk.ts`, `src/game/view/PlayerView.ts` |
| Telapak terkunci, langkah berputar, kepala menoleh | `src/game/people/Footing.ts`, `gait.ts`, `swivel.ts` |
| Penjual dan pembeli di kaki lima | `Pedestrians.keepPosts`, `src/game/view/CrowdView.ts` |
| Warga mengobrol, memotret, membaca pesan, duduk, menunggu bus | `Pedestrians.ts`, `src/game/view/PhoneView.ts`, tempat duduknya dari `src/game/world/furniture.ts` |
| Urusan warga menurut jam, cuaca, dan tempat, serta rutenya | `src/game/people/routine.ts`, `journey.ts`, `arrivals.ts` |
| Pekerja, penjual, dan antrean | `src/game/people/workplaces.ts`, `workers.ts`, `stalls.ts` |
| Rombongan, menyeberang, berteduh | `src/game/people/bands.ts`, `crossing.ts`, `shelter.ts` |
| Gerakan warga berlapis dan peralihannya | `src/game/people/acting.ts`, `acts.ts`, `CitizenRig.ts`, `public/models/people/clips-warga.bin` |
| Model, seragam, dan barang bawaan warga | `src/game/people/cast.ts`, `outfits.ts`, `src/game/view/CarryView.ts` |
| Pengendara motor bertekstur di dekat kamera | `src/game/view/RiderView.ts` |
| Lalu lintas, lampu merah, kendaraan parkir | `src/game/traffic/Traffic.ts`, `LaneNet.ts`, `Signals.ts`, `src/game/view/FleetView.ts` |
| Motor dan kendaraan pinjaman | `src/game/vehicle/Garage.ts`, `config.ts` |
| Daftar jenis kendaraan, porsinya per tingkat jalan, dan kendaraan parkir | `src/game/traffic/fleet.ts`; sumbernya di `docs/KENDARAAN.md` |
| Warna, tulisan, stiker, pelat, dan debu kendaraan warga | `src/game/view/paints.ts`, `liveries.ts` |
| Jam, matahari, cuaca BMKG | `src/game/env`, `src/lib/weather.ts`, `src/app/api/cuaca/route.ts` |
| Bayangan seluruh kota, awan, warna film | `src/game/world/SkyShade.ts`, `clouds.ts`, `film.ts` |
| Kualitas awal, rasio piksel, dan layar penuh di ponsel | `src/lib/device.ts`, `src/game/world/quality.ts`, `AdaptiveResolution` di `src/game/core/frameStats.ts` |
| Cahaya lampu kota, aspal basah, hujan | `src/game/world/CityLight.ts`, `src/game/view/Daylight.ts`, `Rain.ts` |
| Perabot jalan, kabel, papan, reklame | `src/game/world/furniture.ts`, `chunkGeometry.ts`, `textures.ts` |
| Narik: pesanan, rute, bintang | `src/game/jobs/Jobs.ts`, `src/game/geo/Navigator.ts`, `src/game/view/JobView.ts` |
| Karakter dan pakaian | `src/components/play/CharacterMenu.tsx`, `src/game/progress/appearance.ts`, `wardrobe.ts`, `fabric.ts` |
| Garasi dan saldo hasil narik | `src/game/progress/wallet.ts`, `roadside.ts`, `src/components/play/GarageMenu.tsx` |
| Suara kota dan rekaman | `src/game/audio/CityAudio.ts`, `GameAudio.ts`, `Recordings.ts`; pengolahnya `tools/audio/build.py` |
| Penyaring yang terlihat kamera | `src/game/world/Visibility.ts`, `cells.ts`, `Scatter.ts` |
| Layar bersih | `src/stores/settingsStore.ts`, `src/components/ui/SettingsForm.tsx`, `src/components/play/Hud.tsx` |
| Pilihan jawaban saat menyapa | `src/game/people/dialog.ts`, `src/game/core/GameSession.ts`, `InputManager.ts`, `src/components/play/Hud.tsx` |
| Petunjuk tombol yang hilang sendiri | `src/components/play/Coach.tsx`, `Controls.tsx` |
| Gedung khas: Siola, Majapahit, delapan fasad Tunjungan | `src/game/world/Landmarks.ts`, `tools/models/facades.py`, `facade_kit.py`, `landmarks.py` |
| Tempat khas di luar Tunjungan (K12) | `tools/models/icons.py`, `icons_more.py`, `slim_glb.py`, `icons` di `tools/map/config.json`, halamannya `tools/map/sbymap/grounds.py` |
| Tinggi gedung dari satelit (K12) | `tools/map/fetch_heights.py`, `tools/map/sbymap/heights.py` |
| Bentuk masjid, pasar, sekolah, bank, dan gedung umum lain (K12) | `tools/map/sbymap/uses.py`, `src/game/world/publicForms.ts` |
| Menara yang terlihat dari seberang kota (K12) | `src/game/world/distantSkyline.ts` |
| Unduhan awal sejak halaman depan, dan kemasan model | `src/game/core/firstFiles.ts`, `early.ts`, `modelPack.ts`, `src/game/world/chunkWorkers.ts`, `tools/models/squeeze-glb.mjs` |
| Pipeline peta | `tools/map/build_map.py`, `tools/map/sbymap` |
| Model kendaraan dan orang | `tools/models` |

## Menjalankan dan menguji

Perintah lengkap ada di README. Hasil terakhir:

| Perintah | Hasil |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Bersih |
| `npm test` | 472 dari 472 lulus |
| `tools/map/.venv/Scripts/python -m pytest tools/map/tests -q` | 43 dari 43 lulus |
| `npm run map:validate` | 22 dari 22 lulus pada peta `2026.12.25-1` |
| `npm run build` | Berhasil |
| `npm run test:e2e` | 47 dari 47 lulus (port 3118, 1 worker). Tes mencegat becak tidak stabil, lihat bagian risiko |
| `npm run perf` | Sesudah K12 sampai K17 digabung, sedang 1080p, Iris Xe: 59,88 FPS median siang dan malam hujan, sama dengan `master` sebelumnya. Jumlah frame 6 sampai 8% lebih sedikit dan resolusi otomatis satu tingkat lebih rendah. Komputernya sedang sibuk; patokan saat sepi tetap K10, P95 16,8 ms |

Rincian dan batasnya di `docs/VALIDATION.md`.

## Lokasi asli dan tinggi gedung (K12)

- **Urutan sumber tinggi:** angka yang dicari satu per satu, tag `height` OSM, satelit Google Open Buildings 2.5D, jumlah lantai OSM, lalu taksiran. Tersisa 361 dari 11.216 gedung (3,22%) yang ditaksir.
- Data satelit jenuh di sekitar 95 m, jadi menara yang lebih tinggi harus punya sumber lain.
- **Tempat khas:** Tunjungan Plaza, Grahadi, Balai Kota dan Taman Surya, Balai Pemuda, Bambu Runcing, Pasar Genteng, BG Junction, JW Marriott, dan Masjid Peneleh.
- **Belum dimodelkan:** Pasar Blauran, Pasar Tunjungan, Tunjungan Electronic Centre, DoubleTree, Kantor Pos, dan sisa sisi barat Tunjungan. Foto rujukan berlisensi terbukanya belum ditemukan. Gedungnya tetap ada, dengan tinggi dari data dan bentuk umum.
- `khas.glb` dibuat ulang dengan `node tools/models/run-blender.mjs icons`, lalu dikemas dengan `node tools/models/squeeze-glb.mjs public/models/khas.glb`. `slim_glb.py` menyimpan warna titik dalam 8 bit, karena Blender selalu menulis 16 bit.

## Peta

- Snapshot OSM 2026-12-23T03:33:21Z, versi peta `2026.12.25-1`, origin 691787 E 9197584 N (EPSG:32749).
- Diimpor 4,02 km², dapat dimainkan 2,83 km² dengan 24,2 km jalan inti.
- Akurasi absolut belum terverifikasi.
- Perkiraan: tinggi 361 dari 11.216 gedung, isi kampung dan gang, lebar sebagian jalan, waktu lampu merah, dan semua trotoar, marka, pohon, perabot jalan, serta lampu jalan. Medan datar. Aturannya di `docs/MAP-DATA.md`.

## Keputusan dan alasannya

- **World Rapier dilangkahkan manual**, satu langkah 1/60 detik per langkah simulasi. Dengan begitu mobil, checkpoint, dan rekaman ghost selalu sinkron pada FPS berapa pun.
- **React hanya menerima ringkasan 10 kali per detik.** Keadaan per frame ada di `GameSession`.
- **Geometri dibentuk di Web Worker dari data ringkas**, bukan GLB per chunk. Peta jadi 2,48 MB dengan gzip dan tampilan bisa diubah tanpa membangun ulang peta.
- **Chunk dipecah menjadi petak 64 m yang berbagi buffer.** Tiap frame, tembok gedung membentuk garis langit per kolom layar, lalu petak, pohon, lampu, kendaraan, dan warga yang tertutup dilewati. Dihitung di CPU pada frame yang sama, jadi tidak ada benda yang terlambat muncul seperti pada occlusion query GPU. `__surabaya.view.everything = true` mematikannya untuk perbandingan.
- **Gladi bersih shader.** Warga dan kendaraan digambar sekali di balik layar sebelum muncul (`rehearse` di `GameWorld.tsx`). Tanpa itu ada sendatan lebih dari 100 ms di detik-detik awal.
- **Cuaca lewat server sendiri** (`/api/cuaca`) dengan cache 30 menit, karena BMKG membatasi jumlah permintaan. Kejar Waktu selalu kering supaya rekor adil.
- **Kendaraan yang sedang dikemudikan warga tidak bisa direbut.** Hanya yang parkir yang bisa dipinjam.
- **Merek di reklame, gerobak, dan toko adalah rekaan.**
- **Fasad khas berwarna per titik, bukan per bahan.** Delapan gedung berbagi enam bahan di satu berkas, jadi warnanya bebas tanpa menambah draw call. Bahan bernama `glass` dan `lamp` menyala pada malam hari.
- **Google Street View tidak dipakai sebagai rujukan** karena pedomannya melarang menjiplak bentuk dari citranya. Rujukannya Mapillary dan Wikimedia Commons, daftarnya di `docs/CREDITS.md`.
- **Isi ruangan di balik kaca adalah gambar semu di shader** (`roomAt` di `materials.ts`). Tidak ada geometri tambahan, dan di atas 80 m tinggal satu warna.
- **Noda, retak, dan plester lepas dihitung di shader dari satu tekstur derau**, dengan benih per gedung di byte keempat normal (`meshAttributes.ts`), supaya gedung yang teksturnya sama tetap berbeda.
- **Kota disembunyikan selama memuat.** Bila ikut digambar, tiap shader ditunggu satu per satu dan halaman berhenti sekitar empat detik. Sekarang semuanya disusun bersamaan lewat `compileAsync` (`warmUp` di `GameWorld.tsx`).
- **Tekstur kota dibuat saat runtime.** Tidak ada urusan lisensi dan unduhan tetap kecil.
- **Rekaman suara melapisi suara buatan kode** (`Recordings.ts`). Totalnya 0,9 MB, baru diambil setelah suara dinyalakan, dan tidak diambil bila pemain membisukan suara atau memakai mode hemat data. Bila gagal, suara buatan kode tetap terdengar. Mesin mobil tetap buatan kode karena rekaman kabinnya hanya gemuruh tanpa nada.
- **Orang memakai Microsoft Rocketbox (MIT)**, bukan model buatan sendiri, atas permintaan pemilik. Semua avatar memakai rangka yang sama sehingga satu berkas animasi melayani semuanya.
- **Kecepatan klip mengikuti kecepatan badan** agar kaki tidak meluncur. Waktu animasi diatur oleh `PersonRig`, bukan oleh `AnimationMixer`.
- **Warga mencari celah sebelum melangkah** (`passage` di `strolling.ts`). Tiap 0,16 detik badan selebar 0,44 m disapukan ke depan jalurnya. Bila terhalang tiang, gerobak, atau kendaraan parkir, dipilih geseran terkecil yang bebas dan geseran itu ditahan sampai bendanya terlewati. Bila trotoarnya tertutup, ia turun selangkah ke tepi aspal.
- **Warga bukan benda fisika.** Mereka bergerak di jalur trotoar, memakai sinar untuk tanah dan rintangan, serta selalu didorong keluar dari badan mobil. Badan fisika baru dibuat saat orangnya terlempar (`Ragdoll`), paling banyak lima sekaligus, lalu dibuang begitu ia tergeletak diam.
- **Orang yang tergeletak tidak bertumbukan dengan kendaraan.** Ia tersapu ke samping (`Ragdoll.sweep`), jadi mobil tidak terganjal dan tidak ada yang terlindas. Semua orang bangun sendiri.
- **Warga yang sibuk terlambat sadar.** Lama terpakunya di `FLINCH`. Orang yang waspada hampir selalu sempat menghindar; yang memegang ponsel, mengobrol, atau membelakangi mobil bisa tertabrak.
- **Benda roboh tidak menambah draw call.** `LooseProps` menulis ulang titik benda itu di buffer kota. Benda baru yang boleh roboh harus digambar lewat `loose` di `furniture.ts` atau `yardProps.ts` dan punya barisnya sendiri di `LOOSE_KINDS`.
- **Penyok hanya memindahkan titik model yang sudah ada.** Geometri aslinya dipakai bersama; salinan posisinya baru dibuat untuk panel yang penyok.
- **Setir lebih tajam di kecepatan kota** (`tire.cornering`, `steering.easeOff`, dan `steering.scrub` di `config.ts`). Menahan belok penuh mengurangi gas dan sedikit mengerem, supaya mobil masuk ke simpang tanpa mundur. Mulai 54 km/jam pengaruhnya berkurang, dan di 90 km/jam tinggal 30%.
- **Kamera menyusul mobil, bukan mendahuluinya.** Pemilik pusing saat jalan berbelok-belok, karena kamera K11 sempat dibuat menoleh ke dalam tikungan. Sekarang selisih arah yang kecil nyaris diabaikan dan putarannya dihaluskan (`TURN` di `ChaseCamera.ts`). Antisipasi arah belok sudah dicoba lagi dalam versi halus dan tetap membuat kamera kebablasan, jadi jangan dipasang kembali.
- **Kunci kursor dimatikan di layar sentuh** karena mengacaukan penangkapan jari.
- **Drei, GeoPandas, dan Osmium tidak dipakai** walaupun disebut di pedoman, karena belum ada bagian yang membutuhkannya.
- **Layar bersih** mati secara bawaan. Minimap dilepas supaya interval gambarnya ikut berhenti. FPS dan petunjuk keyboard disembunyikan. Peta besar, kontrol sentuh, peringatan (`warn`), pesanan dan dialog tetap bisa dipakai. Pilihan GPS tetap terpisah.
- **Percakapan** tetap terikat pada satu warga. Pilih 1 atau 2, termasuk di papan angka, atau ketuk jawaban. Jeda dan peta besar menghentikan waktu jawab. Menjauh dari warga, naik kendaraan, mengulang permainan atau tidak menjawab selama 8 detik menutup pilihan. Takarir gedung dan penumpang tetap tanpa pilihan.
- **Karakter tersedia di kedua mode.** `surabaya-drive:karakter` hanya menyimpan ID karakter dan gaya pakaian. Jika pilihan gagal dimuat, pemain awal dipakai tanpa menimpa simpanan. Calon karakter memiliki material terpisah dari pemain dan warga. Batas kain mengikuti petak 1024 × 1024 pertama pada atlas tiap model. Periksa lagi bila susunan tekstur berubah.
- **Karakter dan mobil di menu diperlihatkan langsung di kota.** `Showroom` meminjam kamera permainan, mencari sudut yang tidak terhalang tembok, kendaraan, atau orang, lalu mengembalikan kameranya. Tidak ada kanvas WebGL kedua, dan pakaian terlihat di cahaya serta cuaca yang sebenarnya.
- **Garasi hanya di Jelajah Bebas.** Saldo dihitung dari `surabaya-drive:narik` dikurangi harga yang dibayar di `surabaya-drive:garasi`. Ubah harga di `src/game/progress/wallet.ts`. Kunci lama tetap sama. Penyimpanan mengikuti origin browser, termasuk port.
- **Pemain selalu mulai di hatchback.** Pilihan cat diterapkan langsung. Kendaraan terakhir yang dipanggil dicoba diparkir lagi saat model siap di Jelajah Bebas. Posisi persis tidak disimpan. Tombol Datangkan mencari tempat hingga 40 m dengan ruang maju 4 m dan tidak memindahkan pemain. `Ride.seed === null` menandai kendaraan milik sendiri.
- **Rekor dikunci pada rute, versi peta, dan konfigurasi mobil.** Mengubah fisika di `config.ts` berarti versi konfigurasinya juga harus dinaikkan.

- **Matahari tidak ikut disembunyikan selama memuat.** Three memasukkan jumlah lampu ke kunci setiap shader, termasuk shader bayangan. Dulu matahari berada di kelompok kota yang disembunyikan, jadi semua shader bayangan disusun ulang tepat saat permainan mulai. `Daylight` kini memasangnya langsung di scene.
- **Gedung khas punya bahan bayangan sendiri** (`shade` di `Landmarks.ts`). Bahan bawaan three dipakai bersama semua benda, dan shadernya bergantung pada benda yang digambar sebelumnya.
- **Resolusi tidak diturunkan bila percuma.** Bila separuh piksel tidak membuat permainan lebih cepat, penyebabnya prosesor, jadi gambarnya dikembalikan tajam selama satu menit sebelum dicoba lagi.
- **Setir motor dibatasi menurut kecepatan dan jalan basah.** Tanpa itu, menahan belok lebih dari satu detik di atas 50 km/jam membuat motor melintir. `tests/unit/fleet.test.ts` menjaganya.
- **Dua puluh jenis kendaraan memakai satu daftar** (`FLEET` di `fleet.ts`). Jenis baru cukup ditambahkan di sana, di `paints.ts`, dan di skrip Blendernya; ukuran, lampu, pengendara, tabrakan, dan serpihannya ikut dari daftar itu. `SPECS` di `config.ts` hanya untuk yang bisa dikendarai pemain.
- **Kendaraan warga membawa jenis permukaannya di UV.** Tabel kelasnya ada di komentar `fleetMaterial` (`FleetView.ts`) dan `encode` (`carkit.py`). Keduanya harus berubah bersama.
- **Kaca kendaraan dekat digambar terpisah** dari badannya, memakai data instance yang sama, supaya sopir dan kabin terlihat. Yang jauh memakai kaca gelap biasa.
- **Jenis yang jarang lewat diunduh sesudah permainan mulai** (`RARE` di `fleet.ts`, berkas `*-rare.glb`). Sebelum datang, `Traffic.has` membuat jalan memakai jenis yang sudah ada.
- **Halaman awal sudah mengunduh permainan.** Kode permainan lebih dulu, lalu `fetchFirst` mengambil peta, model wajib, pemain, dan potongan kota di sekitar titik awal. Mode hemat data di browser mematikannya. Berkas baru yang wajib ada sebelum permainan mulai harus ditambahkan di `firstFiles.ts`; bila lupa, permainan tetap jalan tetapi unduhannya terlambat.
- **Tempat khas di luar Tunjungan tidak ditunggu.** `khas.glb` menyusul lewat `Landmarks.add`. Sebelum datang, menaranya terlihat sebagai siluet dari `distantSkyline.ts`.
- **Yang tidak wajib menunggu `nearCity`** (`GameWorld.tsx`), yaitu saat kota di sekitar titik awal sudah tersusun. Unduhan baru yang dimulai lebih awal akan memperlambat pemain di jaringan lemah.
- **Kendaraan parkir berganti jenis di kode, bukan di peta** (`parkedKind`), jadi peta tidak perlu dibangun ulang.

- **Kegiatan warga dipilih dari peta, bukan dari daftar koordinat (K15).** `routine.ts` membaca jam, cuaca, dan tempat di `graph.json`; pekerja dibaca dari motor parkir, gerobak, hotel, dan kantor. Wilayah baru ikut otomatis. Saat jam tidak diberikan (`moment === null`), perilaku lama berlaku supaya tes lama tetap berarti.
- **Ibadah hanya digambarkan sebagai berjalan menuju masjid.** Begitu tiba dan tidak terlihat kamera, orangnya dilepas.

## Risiko dan kendala

- Ponsel fisik belum diukur.
- Harga Garasi adalah perkiraan awal. Belum ada uji keseimbangan dengan pemain.
- Prakiraan BMKG berlaku per tiga jam untuk satu kelurahan, jadi hujan di game bisa berbeda dari yang sedang turun di jalan.
- Rasa kemudi, suara, ponsel fisik, serta browser selain Chrome belum diuji.
- Layanan WMI di komputer pengembangan ini macet. Akibatnya `taskkill` dan `tasklist` menggantung, dan Playwright bisa berhenti lama setelah tes selesai. Jalankan `npx next start -p 3100` sendiri sebelum `npm run test:e2e`; restart Windows kemungkinan memperbaikinya. `tools/models/shim` ada untuk mengakali masalah yang sama di Blender.
- Blender di komputer ini hanya bisa dijalankan lewat `tools/models/run-blender.mjs`; dipanggil langsung, ia menggantung karena WMI.
- Dua blok bertanda `BEGIN:nextjs` di `AGENTS.md` ditulis ulang oleh `next dev`. Aturan proyek ditulis di luar blok itu.
- `npm run map:test` memakai Python sistem, yang di komputer ini tidak punya pytest. Pakai perintah venv di atas.
- **Tes "mencegat becak" kadang gagal.** Becaknya tidak menepi, jadi "Naik becak" tidak muncul. Gagal 3 dari 10 kali sebelum perbaikan kerb dan 2 dari 8 kali sesudahnya. Perbaikannya dibatalkan pemilik pada 25 Desember 2026, jadi jangan dikerjakan tanpa perintah baru. Yang sempat ditemukan: cegatan batal bila becak tertahan kendaraan lain lebih dari 16 m dari pemain atau total berhentinya melewati 24 detik (`stepTransport` di `Acts.ts`), dan becak tidak bisa memutari mobil pemain yang ditinggal di jalan (`keepLeft` di `Traffic.ts`).
- **Naik kerb sudah diperbaiki, tetapi undakannya masih satu ketinggian.** Dulu pemain tersangkut di tepi kerb dan muncul "Tempatnya terhalang"; sekarang 0 dari 1.416 percobaan di depan bangku. Yang diuji hanya trotoar 14 cm di peta dan tangga di tes unit. Bila tinggi trotoar diubah, jalankan lagi tes "tepi trotoar" di `tests/unit/moves.test.ts`.
- Waktu siap di laptop ini paling banyak dipakai kartu grafis dan prosesor, sekitar 4 sampai 5 detik sesudah unduhan selesai. Kode permainan 1,2 MB kini bagian terbesar dari unduhan wajib. Tes browser di laptop ini hanya bisa dipercaya dengan `--workers=1`; dengan dua browser sekaligus beberapa tes melewati batas waktu. Rinciannya di `docs/VALIDATION.md`.
- **K13:** rumah pengisi, isi gang, dan watak kampung adalah taksiran, bukan survei. Watak bisa dikoreksi per nama jalan lewat `alleys.characters` di `tools/map/config.json`.
- `public/maps` berlisensi ODbL dan harus tetap tersedia bila game dipublikasikan.

## Jebakan yang sudah pernah kena

- **Pembersihan saat keluar permainan.** `<Physics>` membebaskan dunia fisikanya di `useEffect`, dan milik induk berjalan lebih dulu daripada milik anak. Karena itu `GameWorld` membersihkan diri di `useLayoutEffect`. Bila dipindah kembali, keluar ke halaman awal memunculkan `RuntimeError: unreachable`.
- **Panel lampu di model.** Panel sisi cermin dulu menghadap ke dalam, jadi hanya satu lampu yang terlihat menyala. `patch()` di `carkit.py` kini membaliknya, dan `tests/unit/lamps.test.ts` menjaganya.
- **Server yatim di Windows.** Menghentikan `npx next start` atau `npx next dev` kadang hanya mematikan pembungkusnya, dan proses `node`-nya tetap memegang port. Server `dev` yang tertinggal juga menghabiskan prosesor dan memori, sehingga tes dan FPS ikut melambat. Periksa dengan `netstat -ano` setelah menghentikannya, atau jalankan `node node_modules/next/dist/bin/next start` langsung.
- **GLB kendaraan harus dikecilkan setelah dibuat.** `npm run models:build` memanggil `tools/models/pack-glb.mjs` di akhir. Bila satu model dibangun sendiri, jalankan skrip itu, lalu `squeeze-glb.mjs`, pada berkasnya. Arah permukaannya menjadi atribut berselang (`InterleavedBufferAttribute`), jadi pakai `ownGeometry` sebelum mengubahnya.
- **GLB yang dikemas tidak bisa dibuka langsung di Blender atau `GLTFLoader`.** Titiknya disimpan sebagai selisih. Di game dibuka oleh `unpackModel`, di tes juga, dan untuk Blender pakai `node tools/models/squeeze-glb.mjs --unpack berkas.glb` pada salinannya. Berkas `riders*.glb` dan orang tidak dikemas karena justru membesar atau belum didukung.
- **Skrip worker datang berantai.** Tiap worker mengunduh tiga berkas kecil berurutan, dan di jaringan tersendat tiap langkahnya bisa beberapa detik. Karena itu worker kota dinyalakan sejak awal oleh `warmChunkWorkers`.
- **Mengukur koneksi lambat.** Pembatas jaringan bawaan Chrome tidak berlaku untuk Web Worker, dan sertifikat buatan sendiri mematikan cache. Keduanya membuat hasil pengukuran salah.
- **Nama bahan di model.** `paint` hanya untuk cat kendaraan, karena Garasi mengganti warnanya.
- **Build lama di port tes.** Pilih `E2E_PORT` yang kosong (bawaan 3100), lalu sesuaikan `--url` untuk pengukuran. Playwright dan `npm run perf` memakai server yang sudah berjalan. Sesudah `npm run build`, hentikan server lama dan jalankan lagi, atau hasilnya milik build sebelumnya.
- **Mixer tidak menulis ulang pose yang sama.** `AnimationMixer` melewati tulang yang nilainya tidak berubah, misalnya selama jeda. Tulang yang diputar sesudah klip harus terdaftar di `ADJUSTED` pada `PersonRig.ts`, kalau tidak putarannya menumpuk tiap frame.
- **Jawaban Rapier di tepi trotoar.** `computedGrounded()` bernilai salah saat kapsul bertumpu di bibir trotoar, padahal badannya tertahan. `Walker` karena itu juga menganggap menapak bila turunnya tertahan. Normal kontak dengan lantai pun sering keliru arah, jadi arah kerb diambil dari letak titik kontak (`against` di `Walker.ts`), bukan dari `normal1`.
- **Kunci kursor dijawab belakangan.** `requestPointerLock` bisa berhasil setelah menu terbuka. `InputManager` melepasnya lagi bila sudah tidak diminta.
- **Tes dan jam komputer.** Lalu lintas dan warga berkurang pukul 22.30 sampai 04.30. Tes yang menghitung jumlahnya harus mengunci waktunya lebih dahulu.
- **Tombol sentuh.** Browser tidak mengirim `click` untuk jari kedua selama jari lain menahan gas atau tongkat. Pakai `tapping` di `src/components/play/Hud.tsx`, bukan `onClick` saja.
- **Simulasi sentuh di tes.** `touchEnd` pada `Input.dispatchTouchEvent` diisi titik yang diangkat, bukan titik yang masih menempel.
- **Benda kecil wajib ditandai.** Di `cells.ts`, segitiga benda kecil ditaruh di ujung tiap petak dan tidak digambar dari jauh. Perabot baru yang kecil didaftarkan di `SMALL_THINGS` atau `SMALL_STRIPS`, atau dibungkus `mesh.detail(...)`. Sebelum ada ini, pot dan jeruji memakan 58% segitiga kota.
- **Larik mesh kota kosong sesudah diunggah.** `uploadOnce` melepas salinan di RAM, jadi `uv`, `tint`, dan `index` chunk tidak bisa dibaca lagi. Hanya posisi dan arah gedung yang tersisa, karena benda roboh mengubahnya.
- **Tiang tabrakan hanya ada dalam 100 m dari pemain** (`plant` di `ChunkStreamer.ts`). Sinar atau sapuan yang jauh dari pemain tidak akan mengenai pohon dan lampu.
- **Tes browser bersamaan.** Tiga browser sekaligus di kualitas sedang pernah gagal dengan `ERR_INSUFFICIENT_RESOURCES`. Karena itu `openPlay` memakai kualitas rendah.
- **Tempat duduk pemain.** `acts/spots.ts` menghitung ulang letak kursi dari angka yang sama dengan `furniture.ts` dan `yardProps.ts`. Bila bentuk bangku, halte, gerobak, atau tenda diubah, sesuaikan juga di sana; `tests/unit/acts.test.ts` gagal bila tidak cocok.
- **Arah hadap yang berubah di tengah putaran.** Klip berbalik mengikuti sisa putaran. Jangan mengganti tujuannya mendadak, misalnya dengan `footCamera.snap(pose)`, karena badan terlihat menghadap arah lama sesaat.
- **NaN di suasana.** Satu angka cuaca yang hilang menghitamkan seluruh gambar 3D. Laporan dari server diperiksa oleh `isReport` di `src/game/env/liveWeather.ts`; kolom baru di `WeatherReport` harus ikut diperiksa di sana.
- **Cuaca di tes.** Selalu tiruan lewat `steady`, supaya hasil tidak bergantung pada cuaca dan jam sungguhan.
- **Alpha tekstur fasad.** 255 berarti ikut warna cat, 128 polos, 0 kaca. Gambar baru yang lupa mengisi dasarnya akan tampil sebagai lubang hitam.
- **Lapisan fasad.** Nomornya dititipkan di alpha `tint` bersama penanda `LIT` (128), jadi paling banyak 128 lapisan.
- **Material aset dipakai lagi oleh kota berikutnya.** Saat kode dimuat ulang oleh `next dev`, `CityLight` baru menambal material yang sudah ditambal, dan kota menjadi hitam dengan pesan `redefinition`. Kait aslinya kini disimpan di `hooks` pada `CityLight.ts`.
- **Model yang baru muncul.** Benda dengan shader baru harus lewat `rehearse` di `GameWorld.tsx`. Tanpa itu permainan tersendat lebih dari 100 ms.
- **Benda baru di kota.** Harus ikut disaring lewat `Visibility`, dan bayangannya tetap dihitung walaupun bendanya di luar layar.
- **Fasad baru.** Tambahkan kuncinya di `facades` pada `tools/map/config.json`, bangun ulang peta, lalu buat fungsi bernama sama di `tools/models/facades.py`. `tests/unit/facades.test.ts` memeriksa letaknya terhadap denah dan jalan.
- **`CAST` dan `CITIZENS`.** Trotoar memakai 13 model di `CAST`. `CITIZENS` hanya tujuh model yang juga bisa dipilih pemain; menambahnya membuat pilihan karakter salah.
- **Tali ransel dibentuk dari badan tiap model.** Sinar ke badan harus melewati kepala, karena telinga dan rambut berada tepat di atas bahu.
- **Muka gedung yang maju ke trotoar.** Lebar trotoar di peta tidak menjamin tempatnya kosong. Orang yang dimunculkan harus lolos `indoors` di `arrivals.ts`, kalau tidak ia berjalan di dalam gedung.
- **Trotoar di sudut jalan.** Lajurnya bisa melintas di atas aspal jalan lain. Orang yang hendak berhenti harus memeriksa `SidewalkNet.astride` dahulu.
- **Ukuran jalan.** Ubah hanya di `streetSizes.json`, lalu bangun ulang peta. Angka yang ditulis langsung di kode akan ditolak `sizes.test.ts` atau `test_sizes.py`.
- **Taman di dalam gedung.** Halaman dalam Hotel Majapahit tercatat sebagai taman di OSM. `parks.py` melewatinya, karena isinya milik model gedung.
- **Garis henti di simpang serong.** `Signals.crossed` hanya menghitung garis yang searah laju; tanpa itu, kendaraan dari Jalan Baliwerti dianggap melanggar lampu Jalan Praban.
- **Versi peta.** Menaikkannya mengosongkan rekor Kejar Waktu, karena rekor dikunci pada versi itu.

Untuk memeriksa keadaan game, buka `/play?uji` lalu pakai `window.__surabaya` di konsol. Isinya antara lain `session`, `streamer`, `view`, `useGame`, `useSettings`, dan `autopilot()`.

## Langkah berikutnya

1. **Codex:** belum ada tugas yang siap, karena C4, C5, dan C7 adalah fitur baru yang ditahan pemilik. Buat cabang berikutnya dari `master` terbaru dan baca `docs/PANDUAN-TAMPILAN.md` dahulu.
2. **Claude:** menyetel lagi setir, ponsel, suara, dan reaksi kota menurut catatan pemilik (K5, K6, K7, K11).
3. **Pemilik:** jalankan `npm run build` lalu `npm run start`, setir mobil dan motor sekitar 10 menit, dan selesaikan satu pesanan makanan serta satu penumpang. Catat keluhan tentang setir, rem, kamera, kepadatan lalu lintas, dan suara. Buka juga dari ponsel di Wi-Fi yang sama dengan "Tampilkan FPS" menyala. Hasilnya menjadi bahan penyetelan K5 dan K6 berikutnya.

Urutan lengkap ada di `docs/PEMBAGIAN-TUGAS.md`, dan alasannya di `docs/ROADMAP.md`.
