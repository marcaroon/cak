# Kredit dan lisensi

Ringkasan ini juga tampil di game pada halaman `/kredit`.

## Data

Data peta © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Open Database License 1.0. Rinciannya di [MAP-DATA.md](MAP-DATA.md).

Cuaca dari [BMKG](https://www.bmkg.go.id/data/prakiraan-cuaca), prakiraan untuk Kelurahan Genteng (`35.78.07.1002`). BMKG mewajibkan namanya dicantumkan sebagai sumber dan membatasi 60 permintaan per menit per IP. Cadangannya [Open-Meteo](https://open-meteo.com/), CC BY 4.0, gratis untuk pemakaian nonkomersial. Nama sumber yang sedang dipakai tampil bersama atribusi peta dan di menu jeda.

## Aset buatan sendiri

| Aset | Cara dibuat |
| --- | --- |
| Hatchback, MPV, angkot, pikap, bus (`hatchback.glb`, `vehicles/*.glb`, `vehicles/traffic.glb`) | Blender, `tools/models/cars.py` dan `carkit.py`. Desain orisinal, tidak meniru merek |
| Motor matik dan pengendaranya (`vehicles/motor.glb`, `vehicles/riders.glb`) | Blender, `tools/models/motor.py`. Pengendaranya dari Rocketbox, lihat di bawah |
| Tiang, kabel, gerobak, halte, reklame, bangku, lampu lalu lintas | Dibentuk saat chunk dimuat, `src/game/world/furniture.ts` dan `src/game/view/SignalView.ts` |
| Siola dan Majapahit (`siola.glb`, `majapahit.glb`) | Blender, `tools/models/landmarks.py`, di atas denah OSM |
| Delapan fasad khas Tunjungan (`tunjungan.glb`) | Blender, `tools/models/facades.py` dan `facade_kit.py`, di atas denah OSM. Teksturnya dibuat dengan rumus, bukan dari foto |
| Tekstur jalan, fasad, isi toko, papan toko, spanduk, langit, pohon | Digambar saat game dimuat, `src/game/world` |
| Pagar, tenda, pot, gapura, jemuran, bendera, unit AC, balkon | Dibentuk saat chunk dimuat, `src/game/world/yardProps.ts` dan `facadeDetail.ts` |
| Rumah kampung, teras, isi gang, pos kamling, musala, nisan, dan mural | Dibentuk dan digambar saat chunk dimuat, `src/game/world/homes.ts`, `alleyProps.ts`, dan `kampungTextures.ts` |
| Suara mesin mobil, ban, klakson, jangkrik, penjual keliling, dan cadangan untuk semua rekaman | Disintesis dengan Web Audio, `src/game/audio` |
| Gambar halaman awal | Tangkapan layar game, `tools/capture-hero.mjs` |

Foto referensi untuk bentuk bangunan, tidak disertakan dalam proyek: [Tunjungan Siola di 2022](https://commons.wikimedia.org/wiki/File:Tunjungan_Siola_di_2022.jpg) dan [Hotel Majapahit](https://en.wikipedia.org/wiki/Hotel_Majapahit).

### Foto rujukan fasad Tunjungan

Foto-foto ini hanya dilihat untuk menaksir bentuk, tinggi, dan warna. Tidak ada yang disalin ke dalam proyek atau dipakai sebagai tekstur.

| Gedung | Foto | Pembuat dan lisensi |
| --- | --- | --- |
| Locaāhands | [2025 (01)](https://commons.wikimedia.org/wiki/File:Loca%C4%81hands,_2025_(01).jpg) | Bahnfrend, CC BY-SA 4.0 |
| Graha Tunjungan | [2025 (01)](https://commons.wikimedia.org/wiki/File:Graha_Tunjungan,_2025_(01).jpg) | Bahnfrend, CC BY-SA 4.0 |
| Varna Hotel dan no. 37 | [2025 (01)](https://commons.wikimedia.org/wiki/File:Varna_Culture_Hotel,_2025_(01).jpg), [2025 (02)](https://commons.wikimedia.org/wiki/File:Varna_Culture_Hotel,_2025_(02).jpg) | Bahnfrend, CC BY-SA 4.0 |
| Suasana dan lampu jalan | [2025 (01)](https://commons.wikimedia.org/wiki/File:Tunjungan,_2025_(01).jpg), [2025 (02)](https://commons.wikimedia.org/wiki/File:Tunjungan,_2025_(02).jpg) | Bahnfrend, CC BY-SA 4.0 |
| No. 60 | [Rabobank Tunjungan (historical)](https://commons.wikimedia.org/wiki/File:Rabobank_Tunjungan_(historical)_-_panoramio.jpg) | Panoramio, CC BY-SA 3.0 |
| Monumen Pers Perjuangan | [Gedung Seiko](https://commons.wikimedia.org/wiki/File:Gedung_Seiko_Tunjungan_Surabaya.jpg), [2025 (01)](https://commons.wikimedia.org/wiki/File:Monumen_Pers_Perjuangan_Surabaya,_2025_(01).jpg), [(2)](https://commons.wikimedia.org/wiki/File:Monumen_Pers_Perjuangan_Surabaya_(2).jpg) | Rony Sugiharto, CC BY-SA 4.0; Bahnfrend, CC BY-SA 4.0; pembuat ketiga di halaman berkasnya |
| Seluruh koridor, termasuk no. 43 dan jembatan | [Mapillary](https://www.mapillary.com/), 23 Oktober 2024 | danbjoseph untuk Palang Merah Indonesia, CC BY-SA 4.0 |

**Google Street View tidak dipakai.** [Pedomannya](https://about.google/brand-resource-center/products-and-services/geo-guidelines/) melarang membuat data dari citra Street View, termasuk menjiplaknya.

Merek di reklame dan gerobak adalah rekaan. Nama usaha di papan toko bersifat umum dan tidak merujuk ke usaha tertentu. Pengecualiannya nama gedung yang memang menjadi penanda tempat, yaitu Varna Hotel dan Graha Tunjungan. Game ini tidak berafiliasi dengan keduanya.

### Foto rujukan kampung dan gang

Semuanya dari [Wikimedia Commons](https://commons.wikimedia.org/) dan hanya dilihat untuk menaksir bentuk, ukuran, dan warna rumah serta isi gang. Tidak ada yang disalin atau dipakai sebagai tekstur.

| Tema | Foto | Pembuat dan lisensi |
| --- | --- | --- |
| Kampung tua | Kampung Lawas Maspati, 2025 (01), (02), (03) | Bahnfrend, CC BY-SA 4.0 |
| Rumah tua Peneleh | Rumah Lama Gang Peneleh Surabaya; Omah Lawas ing Penelih Surabaya | Fhikri Latifi, CC BY 4.0 |
| Rumah Plampitan | Rumah Jalan Plampitan; Rumah di Plampitan 2; Rumah Plampitan; Tampak samping Rumah | Tika Yulia, CC BY 4.0 |
| Gapura | Gapura Kampung Peneleh; Gapura Kampung Peneleh 2 | Hd. Aisya, CC BY 4.0 |
| Gapura | Gerbang Timur Gang Grahadi | Darrent Tse, CC0 |
| Musala | Langgar dukur Peneleh (1), (7) | Ulumarifah, CC BY 4.0 |
| Makam di gang | Makam Ditengah Jalan GG Peneleh | Reski halda, CC0 |
| Kampung padat Kedungdoro | KITLV 160185, 160187, 160190 | Fridus Steijlen, CC BY 4.0 |
| Pos kamling | Pos Kamling Kebanaran; Pos Kamling Wonoresik | SATELIT BM9, CC BY-SA 4.0 |
| Pos kamling | Pos Kamling Jombatan Jombang | Indonesiagood, CC BY 4.0 |

Nama gang di gapura diambil dari nama jalan OpenStreetMap. Nama warung, musala, dan tulisan di papan gang adalah rekaan.

## Perangkat lunak dan font

| Komponen | Lisensi |
| --- | --- |
| Next.js, React, Three.js, React Three Fiber, react-three-rapier, Zustand, Tailwind CSS | MIT |
| Rapier | Apache-2.0 |
| Font Overpass | SIL Open Font License 1.1 |
| Shapely, NumPy (hanya pipeline) | BSD 3-Clause |
| pyproj (hanya pipeline) | MIT |

## Aset luar: orang dan animasi

Semua orang memakai [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft, lisensi MIT. Teks lisensinya ikut dikirim di `public/models/people/LICENSE.txt` dan wajib tetap ada.

| Berkas di game | Sumber |
| --- | --- |
| `player` | Male_Adult_01 |
| `m1`, `m2`, `m3`, `m4` | Male_Adult_09, 08, 17, 15 |
| `f1`, `f2`, `f3` | Female_Adult_06, 03, 08 |
| `clips.bin` | 13 animasi `m_*` dan 9 animasi `f_*`, daftarnya di `tools/models/people.py` |

Perubahan: tekstur digabung dan diperkecil (warga 1024 px dengan peta relief 512 px), warna kulit `m1`, `m2`, `f1`, `f2`, dan `f3` digelapkan sedikit, segitiga warga dikurangi, tulang wajah dilebur ke kepala, dan arah permukaan helai rambut diperbaiki. Berkas sumber disimpan di `tools/models/source/rocketbox` (520 MB, diabaikan Git): isi tiap avatar di `avatars/<Nama>/`, animasi `.max.fbx` di `animations/`, dan `LICENSE.md`.

## Aset luar: rekaman suara

Semuanya CC0 menurut halaman sumbernya, jadi pencantuman nama tidak wajib. Diunduh 24 Desember 2026 atas izin pemilik, lalu dipotong, disaring, dan diratakan kerasnya oleh `tools/audio/build.py`. Berkas sumbernya di `tools/audio/source` (6,9 MB, diabaikan Git).

| Berkas di game | Dipakai untuk | Pembuat dan sumber |
| --- | --- | --- |
| `street.mp3` | Dengung jalan besar | Kang_Alpin, [Jakarta Salemba Crossroads ambience](https://freesound.org/s/611054/) |
| `birds.mp3` | Burung di siang yang sepi | bagustris, [soundscape_depankimia_ITS](https://freesound.org/s/395780/), direkam di kampus ITS Surabaya |
| `cabin.mp3` | Gemuruh mobil | NachtmahrTV, [Car Engine interior](https://freesound.org/s/556692/) |
| `single.mp3` | Motor putaran rendah | jonatantevaniemi, [honda-monkey-sound-9](https://freesound.org/s/773004/) |
| `scooter.mp3` | Motor putaran tinggi dan motor yang lewat | nickpursehouse, [Scooter drive by](https://freesound.org/s/509522/) |
| `rain.mp3` | Hujan | Kresiek The Furry, [AMB Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1) |
| `thunder.mp3` | Guntur | unfa, [Close Thunder 1](https://freesound.org/s/124548/) |
| `shots.wav` | Pintu mobil | looneybits, [Car_door_SFX](https://opengameart.org/content/cardoorsfx) |
| `shots.wav` | Langkah kaki | GboxMikeFozzy, [Footsteps](https://opengameart.org/content/footsteps-0) |

## Rujukan keterangan gedung

- Siola: [Good News From Indonesia](https://www.goodnewsfromindonesia.id/2024/08/13/kenalan-sama-gedung-siola-gedung-apa-sih) dan [Indonesia Travel](https://www.indonesia.travel/gb-en/destination/java/east-java/museum-surabaya/). Tahun berdirinya berbeda antar sumber, jadi tidak disebut di game.
- Hotel Majapahit: [Hotel Majapahit](https://en.wikipedia.org/wiki/Hotel_Majapahit) dan [Insiden Hotel Yamato](https://en.wikipedia.org/wiki/Yamato_Hotel_incident).

## Aset luar yang sudah diperiksa tetapi tidak dipakai

- **CGTrader**: ketentuannya mengizinkan pemakaian di game hanya bila model tidak bisa diambil kembali oleh pengguna. Game web mengirim GLB langsung ke browser sehingga syarat itu sulit dipenuhi. [Ketentuan](https://www.cgtrader.com/pages/terms-and-conditions), bagian 21A.
- **Kenney Car Kit**: CC0, 45 aset kendaraan. Tidak dipakai karena gaya kartunnya berbenturan dengan orang yang realistis, dan tidak ada angkot atau motor matik. [Halaman aset](https://kenney.nl/assets/car-kit)
