# Pembagian tugas Claude dan Codex

Ditulis 23 Desember 2026. Berkas ini juga menjadi papan tugas: siapa pun yang mulai atau selesai mengerjakan sesuatu memperbarui kolom Status.

| Pihak | Bagian |
| --- | --- |
| **Codex** | Aturan main, uang dan misi, menu dan HUD, penyimpanan, tes browser |
| **Claude** | Tampilan kota, model 3D, gerak orang, rasa berkendara, cahaya, suara, performa, data peta |
| **Pemilik** | Mencoba rasa, menguji di ponsel, dan memutuskan hal yang ditandai "menunggu pemilik" |

Pembagian ini mengikuti batas folder supaya keduanya jarang menyentuh berkas yang sama. Bagian Codex bisa dibuktikan dengan tes. Bagian Claude lebih banyak dinilai lewat gambar, Blender, dan pengukuran.

## Papan tugas

Status: `siap`, `dikerjakan`, `diperiksa`, `selesai`, atau `menunggu …`.

| ID | Tugas | Pemegang | Syarat | Status |
| --- | --- | --- | --- | --- |
| C0 | Port tes browser bisa diatur | Codex | | selesai |
| C1 | Kegunaan uang narik: garasi, cat, dan kendaraan milik sendiri | Codex | C0 | selesai |
| K1 | Fasad Tunjungan yang bisa dikenali, 5 sampai 8 gedung | Claude | Foto rujukan dari pemilik, atau izin memakai foto berlisensi bebas | selesai |
| C2 | Pengaturan "layar bersih" yang juga menyembunyikan minimap | Codex | C1 | selesai |
| C3 | Pilihan jawaban saat menyapa warga | Codex | C1 | selesai |
| K2 | Gerak orang: mulai, berhenti, berbalik, telapak kaki di kerb, kepala menoleh | Claude | K1 | selesai |
| K3 | Warga punya kegiatan: duduk, menunggu, mengobrol, memotret | Claude | K2 | selesai |
| K4 | Halte bernama di data peta | Claude | K1 | menunggu pemilik (ditunda 24 Desember; hasil sementara di `claude/k4-halte`) |
| C4 | Naik angkot dan Suroboyo Bus sebagai penumpang | Codex | K4 | menunggu K4 |
| C5 | Tur sejarah 10 November | Codex | C3, dan sumber sejarah yang disebutkan | menunggu sumber sejarah |
| C6 | Pilih karakter dan pakaian pemain | Codex | K2 | selesai |
| K5 | Menyetel setir, rem, kamera, kepadatan, dan suara | Claude | Catatan pemilik setelah menyetir 10 menit | diperiksa; rasanya menunggu pemilik |
| K6 | Perbaikan untuk ponsel | Claude | Hasil FPS dari ponsel pemilik | diperiksa; ponsel fisik menunggu pemilik |
| K7 | Rekaman suara asli berlisensi bebas | Claude | Izin mengunduh tiap berkas | diperiksa; mutunya menunggu telinga pemilik |
| K8 | Detail bangunan, halaman, jalan, pohon, dan orang di seluruh kota | Claude | K2 | selesai |
| K9 | Semua menu dan layar mengikuti gaya GTA VI, panduan tampilan untuk kedua agen | Claude | C6, permintaan pemilik | selesai |
| K10 | Tampilan lebih realistis: langit, cahaya, gedung, jalan, kendaraan, orang, dan tombol sentuh | Claude | Permintaan pemilik | selesai |
| K11 | Kota Bereaksi: orang bisa tertabrak dan marah, tabrakan berbekas, benda jalan bisa roboh; ditambah lampu kendaraan dan belokan | Claude | Persetujuan pemilik | diperiksa; rasa setir dan suaranya menunggu pemilik |
| K12 | Lokasi asli dan tinggi gedung | Claude | Disetujui pemilik | selesai, digabung 25 Desember |
| K13 | Kampung dan gang | Claude | Disetujui pemilik | digabung 25 Desember; kemiripannya menunggu pemilik |
| K14 | Ragam dan detail kendaraan | Claude | Disetujui pemilik | digabung 25 Desember; rasa setir kendaraan baru menunggu pemilik |
| K15 | Kegiatan dan gerak warga | Claude | Disetujui pemilik | selesai, digabung 25 Desember |
| K16 | Gerak dan interaksi pemain saat berjalan kaki | Claude | Disetujui pemilik | selesai, digabung 25 Desember, termasuk naik becak |
| K17 | Ukuran jalan, taman, dan detail kecil | Claude | Disetujui pemilik | selesai, digabung 25 Desember |
| C7 | Tilang penuh: denda rupiah dan polisi lalu lintas | Codex | Keputusan pemilik tentang arah ini | menunggu pemilik |

**Arahan pemilik, 24 Desember 2026:** jangan menambah aturan atau fitur baru dulu. Fokusnya tampilan dan UI/UX. K3, K5, K6, dan K7 tetap boleh dilanjutkan; C4, C5, C7, dan K4 ditahan. Di hari yang sama pemilik menyetujui satu pengecualian, yaitu paket 1 "Kota Bereaksi" (K11). Paket 2 sampai 4 di `docs/ROADMAP.md` belum disetujui.

**Permintaan pemilik berikutnya, 24 Desember 2026:** kota, kendaraan, warga, dan interaksi jalan kaki ditingkatkan lagi, dikerjakan oleh sesi terpisah di cabang masing-masing. Rinciannya K12 sampai K17 di `docs/RENCANA-PENINGKATAN.md`.

Yang bisa berjalan bersamaan: C0 dan C1 dengan K1, lalu C2 dan C3 dengan K2. Memperluas peta belum boleh dikerjakan siapa pun; syaratnya ada di `docs/ROADMAP.md`.

## Batas berkas

| Pemegang | Lokasi |
| --- | --- |
| **Codex** | `src/app`, `src/components`, `src/stores`, `src/lib`, `src/game/jobs`, `src/game/modes`, `src/game/people/dialog.ts`, `tests/e2e`, `playwright.config.ts`, dan folder baru `src/game/progress` |
| **Claude** | `src/game/world`, `src/game/view`, `src/game/vehicle`, `src/game/traffic`, `src/game/people` selain `dialog.ts`, `src/game/env`, `src/game/audio`, `src/game/geo`, `tools`, `public` |
| **Bersama** | `src/game/core`, `package.json`, `package-lock.json`, `README.md`, `docs`, `AGENTS.md` |

- Tes unit mengikuti pemegang kode yang diuji.
- Di berkas bersama dan berkas milik pihak lain, ubah hanya baris yang benar-benar diperlukan tugasnya. Jangan merapikan atau memindahkan kode di sana.
- Setiap perubahan di berkas milik pihak lain dicatat di bagian Catatan di bawah.
- Bila perubahan yang diperlukan besar, tulis permintaannya di Catatan dan biarkan pemegangnya mengerjakan.
- `src/game/core/GameSession.ts` paling rawan bentrok. Letakkan logika baru di berkas sendiri, lalu panggil dari sana.

## Cara bekerja di komputer yang sama

Cabang `master` disalin ke GitHub `marcaroon/cak`; cabang lain hanya ada di komputer pemilik. Tiap pihak bekerja di worktree dan cabang sendiri, jadi Claude dan Codex boleh berjalan bersamaan. Claude memakai folder utama, dan cabangnya berpindah sesuai tugas yang sedang dikerjakan.

Membuat tempat kerja Codex, dijalankan dari folder utama:

```powershell
git worktree add ../surabaya-drive-codex -b codex/c1-garasi
```

```powershell
npm --prefix ../surabaya-drive-codex ci
```

- Nama cabang diawali nama agen dan ID tugas, misalnya `codex/c1-garasi` atau `claude/k1-fasad`.
- Commit hanya di cabang sendiri. Penggabungan ke cabang utama dilakukan setelah pemilik setuju. Jangan push tanpa izin pemilik.
- Jangan memakai `git reset --hard`, `git clean`, `git stash`, atau memindahkan cabang di tempat kerja pihak lain.
- Bila keduanya terpaksa memakai folder yang sama, bekerjalah bergantian.
- Worktree baru tidak memuat `tools/map/.venv` dan `tools/models/source`, karena keduanya tidak disimpan di Git. Pekerjaan peta dan model orang dilakukan di folder utama.

Yang tetap harus bergiliran:

| Sumber daya | Aturan |
| --- | --- |
| Port tes | Playwright memakai ulang server pada port terpilih. Pakai `E2E_PORT` yang berbeda tiap worktree, bawaan 3100 |
| Port 3000 | Dipakai server pengembangan. Bila sudah terisi, pakai port lain; jangan mematikan server yang bukan milikmu |
| Folder `.next` | Di folder yang sama, jangan menjalankan `npm run build` saat pihak lain sedang menguji |
| Semua tes, build, Blender | Jalankan lewat `node tools/giliran.mjs <perintah>`, supaya sesi di worktree lain menunggu gilirannya |
| GPU | Ukur performa hanya saat tidak ada tes browser atau render lain, karena angkanya akan salah |

## Syarat selesai

1. Perilakunya sudah dicoba di browser, bukan hanya lolos tes. Yang tampil di layar sesuai `docs/PANDUAN-TAMPILAN.md`.
2. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, dan `npm run test:e2e` lulus. Tes tidak dihapus atau dilonggarkan supaya lulus.
3. Bila menyentuh yang digambar: `npm run perf` di kualitas sedang tetap 60 FPS median di komputer ini.
4. Bila mengubah pipeline peta: tes dan validasi peta juga lulus.
5. Setiap peningkatan dicatat di `tools/map/expansion/<id>.json`, lalu `npm run map:todo` dijalankan. Dengan begitu pekerjaan yang sama otomatis masuk daftar saat peta diperluas.
6. Status di papan, `docs/HANDOFF.md`, dan `docs/VALIDATION.md` sesuai keadaan terakhir, termasuk yang belum diuji.

## Catatan

Tulis yang terbaru di atas, dengan tanggal, ID tugas, dan nama agen.

- 25 Desember 2026, perbaikan, Claude: pemain tidak lagi tersangkut di tepi kerb. Hanya `Walker.ts` dan tesnya yang berubah; tidak ada berkas Codex yang tersentuh.
- 24 Desember 2026, K15, Claude: warga punya urusan menurut jam dan tempat, bekerja, antre, berombongan, menyeberang, berpayung, dan berteduh. Yang perlu diketahui tugas lain:
  - `Pedestrians.ts` dipecah. Perilaku baru ditambah di berkas kegiatannya: `routine.ts` (urusan), `workers.ts` dan `workplaces.ts` (pekerja), `stalls.ts` (antrean), `bands.ts` (rombongan), `crossing.ts`, `shelter.ts`, dan `strolling.ts`. Reaksi K11 ada di `upset.ts`.
  - `CitizenRig.ts` memperluas `PersonRig.ts` milik K16 tanpa mengubahnya. Gerakan warga ada di `clips-warga.bin`.
  - Daftar model trotoar adalah `CAST` di `cast.ts` (13 model). `CITIZENS` tetap tujuh model yang juga bisa dipilih pemain.
- 24 Desember 2026, K14, Claude: dua puluh jenis kendaraan, lima di antaranya baru bisa dikendarai. Yang perlu diketahui sesi lain:
  - `Actor.kind` sekarang `FleetKind`, bukan `VehicleKind`. Ukuran dan sifat kendaraan warga dibaca dari `FLEET` di `src/game/traffic/fleet.ts`; `SPECS` hanya memuat yang bisa dikendarai.
  - Berkas di luar batas K14 yang berubah: `core/Aftermath.ts`, `core/GameSession.ts`, `view/GameWorld.tsx`, `view/PlayerView.ts` (letak kaki di motor), `view/Showroom.ts`, `world/CityLight.ts` (letak pendar lampu motor), `app/globals.css` (susunan Garasi di layar pendek), `audio/CityAudio.ts`, `audio/GameAudio.ts`, `jobs/Jobs.ts`, `progress/wallet.ts` (lima harga baru), `progress/roadside.ts`, dan `components/play/GarageMenu.tsx` (baris lebih rapat, terbuka dari atas).

- 25 Desember 2026, muat cepat, Claude: di cabang `claude/muat-cepat`. Yang perlu diketahui Codex: model di `public/models` kini dikemas (`squeeze-glb.mjs`) dan hanya bisa dibaca lewat `unpackModel`; berkas yang wajib ada sebelum permainan mulai didaftarkan di `src/game/core/firstFiles.ts`.
- 25 Desember 2026, K16, Claude: gerak dan interaksi pemain dikerjakan di `claude/k16-pemain-44259f`, lalu digabung bersama K12 sampai K17. Yang perlu diketahui Codex:
  - Berkas Codex yang berubah: `Controls.tsx` (daftar tombol jalan kaki), `Hud.tsx` (petunjuk Q, P, dan Spasi, HUD disembunyikan saat memotret), `Overlays.tsx` (album di menu jeda), `TouchControls.tsx` (jongkok, tembak, tongkat ditarik jauh untuk lari kencang), dan `gameStore.ts` (`phone`, `ball`, `album`, serta kunci petunjuk baru).
  - `wallet.ts` mendapat `treats` dan `payTreat` untuk jajan dan ongkos angkot. Dompet lama tetap terbaca. `wardrobe.ts` hanya meminta klip pemain ikut dimuat.
  - Baru: `PhoneMenu.tsx`, `AlbumMenu.tsx`, `tapping.ts` (dipindahkan dari `Hud.tsx`), dan `src/game/progress/album.ts` (foto disimpan di IndexedDB perangkat, tidak dikirim ke mana pun).
- 25 Desember 2026, K12, Claude: tinggi gedung dari satelit, garis langit jauh, bentuk gedung umum, dan sembilan tempat khas selesai di cabang `claude/k12-lokasi-asli-006c46`, lalu digabung bersama K12 sampai K17:
  - Lapisan fasad 46 ke atas (`layers.ts`) dipakai juga oleh K13 dan K17; susunan gabungannya ada di `layers.ts`: papan instansi 49, lalu kampung 50 sampai 65.
  - Peta dibangun ulang dari gabungan semua cabang, tanpa akhiran `-k12`, lalu `docs/PERLUASAN-PETA.md` dibuat ulang.
  - Berkas bersama yang berubah: `GameSession.ts` (satu baris), `assets.ts` (memuat `khas.glb`), `GameWorld.tsx` (garis langit dan jarak pandang kamera), dan `CityLight.ts` (kabut menipis untuk puncak gedung tinggi).
  - Berkas Codex yang berubah hanya `src/app/kredit/page.tsx` (sumber data tinggi dan sebutan tempat khas).
- 24 Desember 2026, K11, Claude: kamera berkendara ditenangkan karena pemilik pusing di jalan yang berbelok-belok, lalu digabung ke `master` atas persetujuan pemilik. Hanya `ChaseCamera.ts` dan tes barunya yang berubah; tidak ada berkas Codex yang tersentuh.
- 24 Desember 2026, K11, Claude: "Kota Bereaksi" selesai dan digabung ke `master` atas persetujuan pemilik. Codex perlu membuat cabang berikutnya dari `master` terbaru, bukan melanjutkan `codex/c6-karakter`. Yang perlu diketahui Codex:
  - Berkas Codex yang berubah: `settingsStore.ts` (`shake`), `SettingsForm.tsx` (sakelar "Guncangan kamera"), `GarageMenu.tsx` (baris "Ketok magic", hanya muncul bila ada penyok), dan `progress/wallet.ts` (`repairs` dan `payRepair`). `progress/bodywork.ts` adalah berkas baru dengan kunci penyimpanan `surabaya-drive:bodi`.
  - Saldo kini hasil narik dikurangi belanja dan ongkos perbaikan. Dompet lama tanpa `repairs` tetap terbaca.
  - `VEHICLE_CONFIG_ID` naik ke `hatch-3`, jadi rekor Kejar Waktu lama tidak terpakai.
  - `Citizen` punya keadaan baru: `stagger`, `fall`, `rise`, `rant`, `watch`, dan `return`. Orang yang marah bisa disapa untuk minta maaf. Kalimatnya di `people/temper.ts`, terpisah dari `dialog.ts`.
  - Kejadian tabrakan ditangani `src/game/core/Aftermath.ts`, bukan `GameSession.ts`.
  - `npm test` memakai satu proses per inti fisik (`vitest.config.mts`). Batas waktu dan isi tes tidak dilonggarkan.
- 24 Desember 2026, K7, Claude: rekaman diunduh atas izin pemilik dan digabung ke `master` atas persetujuan pemilik. Codex perlu membuat cabang berikutnya dari `master` terbaru. Berkas Codex yang berubah hanya `src/app/kredit/page.tsx` (daftar pembuat rekaman). Rekaman tidak diambil selama suara dibisukan. Tes browser tidak membisukan suara, jadi ikut mengambil 0,9 MB rekaman setelah permainan mulai.
- 24 Desember 2026, K3, K5, K6, dan K10, Claude: selesai dan digabung ke `master` atas persetujuan pemilik. K7 baru sampai daftar calon rekaman. Codex perlu membuat cabang berikutnya dari `master` terbaru, bukan melanjutkan `codex/c6-karakter`. Yang perlu diketahui Codex:
  - Berkas Codex yang berubah: `globals.css` (bayangan huruf, `touch-pad`, `touch-stick`), `TouchControls.tsx` (ikon tanpa kotak, pedal di kanan bawah; semua `data-testid` tetap), `Hud.tsx` (`Speed` menerima `touch`), `Overlays.tsx` (petunjuk putar ponsel bisa diketuk untuk layar penuh), `Landing.tsx`, `PlayScreen.tsx`, dan `settingsStore.ts`. `src/lib/device.ts` adalah berkas baru.
  - Kunjungan pertama dari ponsel mulai di kualitas rendah. Pilihan yang sudah tersimpan tidak berubah.
  - Rasio piksel kanvas dihitung oleh `resolution()` di `world/quality.ts`. Jangan memakai `QUALITY[...].dpr` langsung.
  - `VEHICLE_CONFIG_ID` naik ke `hatch-2`, jadi rekor Kejar Waktu lama tidak terpakai.
  - `Citizen` punya keadaan baru `chat` dan kolom `phone`. `Post` punya `idle`, dan `ChunkStreamer.postsNear` menerima pilihan `{ trade, idle }` serta `raining`.
  - Matahari dipasang langsung di scene oleh `Daylight`. Jangan memindahkannya ke kelompok yang bisa disembunyikan; alasannya di `docs/HANDOFF.md`.
- 23 Desember 2026, C2, C3, C6, dan K9, Claude: digabung ke `master` atas persetujuan pemilik. Codex perlu membuat cabang berikutnya dari `master` terbaru, bukan melanjutkan `codex/c6-karakter`.
- 23 Desember 2026, K9, Claude: pemilik menolak menu Karakter yang berkotak dan meminta semua tampilan mengikuti gaya GTA VI. Aturannya kini ada di `docs/PANDUAN-TAMPILAN.md` dan berlaku untuk kedua agen. Cabang `claude/k9-tampilan` berangkat dari `codex/c6-karakter`. Yang perlu diketahui Codex:
  - Berkas Codex yang berubah: `src/app/globals.css`, `page.tsx`, `kredit/page.tsx`, semua menu di `src/components`, serta `Hud.tsx`, `PlayScreen.tsx`, dan `CityMap.tsx`. Aturan main dan kunci penyimpanan tidak berubah.
  - Kelas `sign`, `button-go`, `button-plain`, `panel`, `segmented`, `wardrobe`, dan `fitting` dihapus. Penggantinya `menu`, `menu-body`, `rows`, `row`, `setting`, dan `choices`.
  - `Wardrobe.preview` diganti `fit`, `unfit`, dan `wear`. Karakter dicoba langsung di kota lewat `src/game/view/Showroom.ts`, tanpa kanvas kedua.
  - Layar bersih menyembunyikan peringatan yang penting, misalnya checkpoint terlewat. Pesan dengan nada `warn` sekarang tetap tampil.
  - Tes baru: `tests/e2e/menu.spec.ts`, `tests/unit/wardrobe.test.ts`, dan satu tes jeda di `footing.test.ts`. Satu tes lama berubah: jam di tes lalu lintas `city.spec.ts` dikunci ke siang, karena jalanan sengaja lengang setelah pukul 22.30. Batasnya tetap.
  - Berkas bersama `src/game/core/InputManager.ts` berubah: kursor yang terkunci setelah menu terbuka langsung dilepas lagi.
- 23 Desember 2026, C6, Codex. Dua berkas Claude di `src/game/view` berubah. `PlayerView.ts` mengganti rangka sambil mempertahankan helm dan status pemain. `GameWorld.tsx` memasang rangka pengganti, menerapkan cahaya kota dan melepas model saat sesi berakhir. Berkas bersama `src/game/core/assets.ts` memuat satu pemain sesuai pilihan awal. Model warga, peta dan aset sumber tetap sama.
- 23 Desember 2026, C2 dan C3, Codex. `cleanScreen` di pengaturan menyembunyikan minimap dan informasi rutin. `dialog.ts` memuat dua jawaban per sapaan. Untuk K3, warga yang sedang diajak bicara tetap berstatus `talk` selama menunggu jawaban (maksimal 8 detik), lalu saat membalas (4,6 detik). Jika warga keluar dari daftar atau berubah status, pilihan hilang. `Pedestrians.ts` dan seluruh berkas milik Claude tetap utuh.
- 23 Desember 2026, K8, Claude: detail kota digabung ke `master` bersama K2 atas persetujuan pemilik. Cabang berikutnya dibuat dari `master` terbaru. Yang perlu diketahui Codex:
  - Versi peta naik ke `2026.12.23-4`, jadi rekor Kejar Waktu lama tidak terpakai. Wilayahnya tidak berubah.
  - `FURNITURE`, `FENCE`, `SURFACE`, dan `FACADE` di `world/layers.ts` bertambah di ujung; nomor lama tetap. Lapisan fasad harus di bawah 128.
  - `textures.ts` dipecah: `pen.ts` (alat gambar dan derau), `facadeTextures.ts` (dinding, toko, isi ruangan), `signArt.ts` (papan, reklame, spanduk).
  - `Citizen` punya `seated` dan keadaan baru `post` untuk penjual dan pembeli. K3 bisa melanjutkan dari sana.
  - Pagar, pot, tenda, dan gapura punya collider. `summon` di Garasi sudah menghindari tiang dan tembok, jadi tidak perlu diubah.
- 23 Desember 2026, K2, Claude: gerak orang selesai. `PersonRig.move` menggantikan pengaturan posisi langsung untuk orang yang dekat, dan `Walker.pace` adalah laju nyata untuk langkah kaki. C6 sudah bisa dimulai.
- 23 Desember 2026, perbaikan, Claude: temuan Codex tentang respons cuaca `{}` sudah diperbaiki dan digabung ke `master`. Laporan yang tidak lengkap diabaikan, cuaca tetap cerah, dan permintaan diulang tiga menit kemudian.
- 23 Desember 2026, C0 dan C1, Claude: `codex/c1-garasi` digabung ke `master` atas persetujuan pemilik. Codex perlu membuat cabang berikutnya dari `master` terbaru.
  - Git hanya menandai tiga dokumen, tetapi ada satu bentrok yang tidak terlihat: bahan fasad K1 bernama `paint`, sama dengan cat kendaraan yang dicari tes Garasi. Bahan fasad diganti menjadi `plaster`. Nama `paint` hanya untuk cat kendaraan.
- 23 Desember 2026, K1, Claude: delapan fasad Tunjungan selesai dan digabung ke `master` atas persetujuan pemilik. Yang perlu diketahui Codex:
  - Versi peta naik ke `2026.12.23-3`, jadi rekor Kejar Waktu lama tidak terpakai.
  - `manifest.facades` sengaja terpisah dari `manifest.landmarks`, sehingga `PLACES` di `dialog.ts` tidak perlu diubah. Bila ingin fasad itu punya cerita, pindahkan kuncinya ke `landmarks` dan tambahkan teksnya.
  - Berkas bersama yang berubah: `src/game/core/assets.ts` (satu model tambahan, `ASSET_PARTS` menjadi 8).
  - Berkas Codex yang berubah: satu paragraf "Aset game" di `src/app/kredit/page.tsx`, menyebut fasad dan bahwa game tidak berafiliasi dengan pemilik gedung.
- 23 Desember 2026, C1, Codex. Berkas Claude yang disentuh adalah `vehicle/Garage.ts` (satu unit per jenis, pertahankan milik pemain saat jauh dan reset), `view/CarModel.ts` (ubah material cat yang sudah ada), dan `view/GameWorld.tsx` (sinkronisasi cat, status model, dan penyaringan kendaraan di luar pandangan). `view/paints.ts` tetap utuh.
- 23 Desember 2026, C1, Codex. Temuan untuk Claude di luar Garasi. Respons tiruan `/api/cuaca` berupa JSON kosong `{}` membuat dunia 3D hitam, sementara HUD tetap tampil. Dengan laporan lengkap tampilan normal. Tes lama memakai JSON yang tidak bisa diurai, kasusnya berbeda.
- 23 Desember 2026, C0, Codex. Port bawaan 3100 dan `E2E_PORT=3191` sudah diuji bergiliran.
- 23 Desember 2026, Claude: repo Git lokal dibuat atas permintaan pemilik.
- 23 Desember 2026, Claude: pembagian dibuat. Belum ada tugas di papan yang dimulai.
