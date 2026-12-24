# Data peta

## Sumber

| | |
| --- | --- |
| Data | OpenStreetMap, diambil sekali lewat Overpass API (`lz4.overpass-api.de`) |
| Snapshot | 2026-12-23T03:33:21Z |
| Berkas | `tools/map/raw/tunjungan.osm.json` (20,5 MB, tidak dikirim ke browser) |
| Kueri | `tools/map/query.overpassql` |
| Versi peta | `2026.12.25-1` |
| Lisensi | ODbL 1.0, © OpenStreetMap contributors |

SHA-256 snapshot tersimpan di `manifest.json` bersama batas wilayah, origin, dan statistik. Game hanya membaca hasil di `public/maps`; tidak ada kueri ke layanan peta saat bermain.

Data dari Pemkot Surabaya, DEMNAS, atau survei lapangan belum dipakai.

## Cakupan

| | |
| --- | --- |
| Area yang bisa dijelajahi | 2,83 km² |
| Area yang diimpor | 4,02 km², termasuk tepi luar sebagai latar |
| Jalan yang bisa dilalui | 38,7 km, dengan 24,2 km jalan inti |
| Gedung | 11.216 gedung dan bagian gedung dari denah OSM, ditambah 4.102 rumah pengisi karangan di celah gang |
| Chunk | 79, masing-masing 256 × 256 m |
| Lampu lalu lintas | 23 simpang |
| Kendaraan parkir | 4.713, termasuk 2.296 motor di gang |
| Perabot jalan, isi halaman, taman, dan isi gang | 12.143, ditambah 2.276 pohon dan 1.578 lampu |
| Taman bernama | 5: Prestasi, Ade Irma Suryani Nasution, Ekspresi, Apsari, dan Aksara |
| Pagar, selokan, teras, kanopi, dan ruas lain | 25.301 ruas |
| Kampung | 344 gang, 35,2 km, dan 93 gapura bernama |
| Pelataran di depan bangunan | 186.245 m² |
| Ukuran | 7,29 MB, 2,48 MB setelah gzip |

Area mencakup Tunjungan, Embong Malang, Blauran, Praban, Genteng Kali, Gubernur Suryo, Yos Sudarso, dan Ketabang Kali. Batasnya mengikuti jaringan jalan agar rute bisa diputar secara legal. Di game, batas tampak sebagai pagar dan garis jingga di peta besar.

## Koordinat

WGS 84 diproyeksikan ke UTM zona 49S (EPSG:32749), lalu digeser ke origin 691787 E, 9197584 N:

```
X = easting − 691787
Y = elevasi relatif
Z = −(northing − 9197584)      utara = −Z, 1 unit = 1 m
```

Transformasi yang sama dipakai untuk jalan, collider, gedung, rute, minimap, dan ghost. Versi TypeScript beserta inversnya ada di `src/game/geo/projection.ts` dan dicocokkan dengan pyproj di tes unit.

UTM memiliki faktor skala. Di wilayah ini, 100 m di permukaan bumi menjadi 100 unit dengan selisih kurang dari 0,006.

## Yang berasal dari sumber dan yang diperkirakan

**Dari OSM:** posisi dan nama jalan, arah satu jalur, larangan belok, denah gedung, sungai, taman, dan jembatan penyeberangan.

**Lebar jalan** (38,7 km):

| Asal | Panjang | Aturan |
| --- | --- | --- |
| Tag `width` | 8,2 km | Dipakai apa adanya |
| Tag `width` per lajur | 11,9 km | Bila `width` dibagi `lanes` kurang dari 2,5 m, nilainya dibaca sebagai lebar satu lajur |
| Tag `lanes` | 1,4 km | Jumlah lajur × lebar standar kelas jalan |
| Ditetapkan per jalan | 0,8 km | `lane` di `streets` pada `config.json`, untuk jalan yang ruangnya tidak cukup bagi lajur bawaan |
| Warisan | 4,3 km | Median ruas lain yang namanya sama |
| Kelas jalan | 12,2 km | Perkiraan penuh dari kelas jalan |

Aturan per lajur dibuat karena banyak jalan di Surabaya ditandai begitu. Jalan Tunjungan, misalnya, tercatat `lanes=4 width=4`, padahal lebar total 4 m tidak mungkin untuk empat lajur. Ini tafsiran, bukan hasil ukur.

**Tinggi gedung** (11.216 gedung dan bagian gedung):

| Asal | Jumlah | Aturan |
| --- | --- | --- |
| Citra satelit | 10.783 | Google Open Buildings 2.5D Temporal, keadaan 30 Juni 2023, petak 0,5 m. Gedung rendah memakai median di dalam denah, menara memakai persentil 75 |
| Tag `height` | 25 | Dipakai bila tidak bertentangan jauh dengan satelit |
| Tag `building:levels` | 11 | 4,02 m per lantai untuk lima lantai ke atas |
| Ditetapkan | 36 | Gedung khas dan menara di atasnya |
| Taksiran | 361 (3,22%) | Satelit tidak membaca gedung di denahnya, biasanya bangunan sangat kecil |

Data satelit itu sendiri adalah perkiraan model, bukan hasil ukur. Yang diketahui: tepinya kabur beberapa meter dan tingginya jenuh di sekitar 95 m. Karena itu menara yang lebih tinggi memakai tag OSM. Dibanding tinggi yang diketahui, selisihnya: Sheraton 0 m, Plaza Sinarmas 1,5 m, Four Points 3,5 m, Menara Mandiri 2,9 m, dan Swiss-Belinn 4,2 m. Gedung yang bertingkat dipecah menjadi menara dan kakinya. Asal tiap angka ada di `stats.buildingHeightSource`; taksiran ditandai `e` di chunk.

**Tempat khas kota** (`icons` di `config.json`) dimodelkan di `tools/models/icons.py`. Tinggi menara Tunjungan Plaza dari `building:part` OSM. Halamannya di `icons.*.grounds`: letak gerbang mengikuti jalan masuk di OSM, sedangkan rumput, plaza, pagar, dan palem ditaksir dari foto.

**Kegunaan gedung umum** (`u` di chunk) dari tag OSM di `raw/places.osm.json`, diambil dengan `query-places.overpassql` pada snapshot yang sama. Kubah, menara, gavel, tiang bendera, dan papan namanya bentuk umum, bukan salinan gedungnya.

**Siola dan Majapahit** dimodelkan di Blender di atas denah OSM. Tingginya (17,5 m dan 10,5 m) serta detail fasadnya dibuat dari foto referensi, bukan pengukuran.

**Delapan fasad khas** memakai cara yang sama: Locaāhands, Graha Tunjungan, no. 43, no. 37, Varna Hotel, no. 60, Monumen Pers Perjuangan, dan jembatan Tunjungan Romansa. Denah dan letaknya dari OSM. Tinggi, pembagian petak, warna, dan ornamennya taksiran dari foto berlisensi terbuka. Sisi yang tidak terlihat di foto dibuat polos. Merek bank dan toko diganti nomor alamat. Daftarnya di bagian `facades` pada `tools/map/config.json`:

- `covers`: gedung tetangga yang ikut digambar oleh model yang sama
- `clearance`: tinggi bebas di bawah bangunan yang melintasi jalan. Denahnya tidak dipotong jalan dan tidak punya collider
- `open`: lantai dasarnya tembus pandang, jadi tidak dihitung sebagai penghalang pandangan

Periode tiap foto berbeda (2010-an sampai 2026), jadi tampilannya bukan keadaan satu hari tertentu.

**Lampu lalu lintas:** simpangnya dari OSM. Letak tiang, garis henti, pembagian fase, dan lamanya hijau (dengan kuning dan jeda merah semua) dibuat oleh pipeline, bukan data Dinas Perhubungan.

**Tempat misi:** 74 tempat bernama dari OSM, seperti restoran, hotel, dan stasiun. Permainan memakai 66 di antaranya, yang bisa dicapai dari jaringan jalan tanpa melanggar arah.

**Halaman** dibuat oleh `tools/map/sbymap/yards.py` dari denah OSM dengan aturan dan acakan yang tetap, bukan hasil survei:

- `yard`: tanah di antara trotoar dan muka toko, kantor, atau gedung publik menjadi pelataran semen. Luasnya diambil dari `ground`, jadi jumlah semua permukaan tetap sama
- `fences`: pagar di tepi persil rumah dan gedung publik dengan celah gerbang, serta pagar seng di sebagian tanah kosong
- `tactile`: ubin pemandu kuning di trotoar jalan utama, putus di simpang dan di sekitar tiang
- `furniture`: pot, dagangan, tenda kaki lima, jemuran, tiang bendera, spanduk, gapura di mulut gang, rumpun pisang, dan ilalang

**Kampung dan gang** dibuat oleh `tools/map/sbymap/alleys.py` dengan aturan umum, bukan daftar gang satu per satu. Jadi wilayah baru ikut terisi saat peta diperluas:

- Gang diambil dari jalan permukiman dan jalan setapak OSM yang diapit rumah. Nama di gapura berasal dari nama gang di OSM; gang tanpa nama tidak mendapat gapura
- Watak gang ditaksir: `old` di dekat sungai (sampai 350 m), `estate` bila rumahnya besar (di atas 135 m²), selain itu `dense`. `alleys.characters` di `config.json` disediakan untuk menggantinya
- Rumah pengisi berdiri di celah kosong di tepi gang dan **bukan denah OSM**. Celah yang terlalu sempit ditutup tembok, seng, pagar, atau tanaman
- `a` pada gedung menyimpan watak dan sisi yang menghadap gang; `fences` jenis 4 sampai 10 dan `furniture` jenis 19 sampai 27 berisi selokan, teras, kanopi, tanaman, kabel, paving bercat, pos kamling, warung, musala, dan nisan
- Letak pos kamling, warung, musala, dan nisan di dalam makam adalah karangan yang wajar, bukan hasil survei

**Taman, median, dan perabot trotoar** (K17, `tools/map/sbymap/parks.py` dan `props.py`):

- Batas taman, namanya, dan sebagian jalan setapaknya dari OSM. Jalur keliling, pohon, semak, bangku, tempat sampah, dan lampunya disusun aturan
- `lids` tutup bak kontrol dan `patches` tambalan galian disebar aturan; bolard berdiri di samping zebra cross dari OSM
- Satu pos polisi dari OSM (way 487567211)
- Lebar trotoar 24 jalan utama ada di `streets` pada `config.json`, masing-masing dengan dasarnya. Hanya dua yang punya sumber; sisanya taksiran. Lihat `docs/UKURAN-JALAN.md`

**Sepenuhnya perkiraan:** trotoar, marka, kerb, gang yang melandai, pohon, lampu jalan, tiang dan kabel, gerobak, halte, reklame, rambu, kendaraan parkir, papan nama toko, warna gedung, dan lebar sungai yang tidak memiliki poligon (26 m).

**Elevasi:** seluruh medan datar. Jembatan sejajar dengan jalan, dan permukaan sungai di −2,4 m.

## Penyederhanaan

- Rute mematuhi arah jalan dan 21 larangan belok. Dua larangan bertipe *via way* belum didukung dan diabaikan.
- 382 denah gedung dipangkas karena menyentuh badan jalan. Dua dibuang karena hampir seluruhnya di atas jalan.
- Jalan yang berpotongan tanpa simpul bersama tidak disambungkan. Di area ini tidak ada kasusnya.
- Pemain bebas melawan arah. Arah satu jalur dipakai oleh rute, GPS, lalu lintas, dan posisi pemulihan.

## Mengubah atau memperluas peta

1. Ubah `bbox` di `tools/map/query.overpassql`, jalankan kueri sekali, lalu simpan hasilnya ke `tools/map/raw/`.
2. Sesuaikan `playableBoundary`, `source.file`, dan `version` di `tools/map/config.json`. Versi harus berubah agar rekor dan ghost lama tidak dipakai di peta yang berbeda.
3. Jalankan `npm run map:build`, `npm run map:validate`, lalu `npm test`.
4. Jalankan `npm run map:todo`. Hasilnya, `docs/PERLUASAN-PETA.md`, menyebut peningkatan yang sudah ikut otomatis dan yang masih harus dikerjakan di wilayah baru.

Untuk wilayah yang jauh lebih besar, gunakan [ekstrak Jawa dari Geofabrik](https://download.geofabrik.de/asia/indonesia/java/) yang dipotong dengan Osmium, bukan Overpass.

Pipeline memakai Shapely dan pyproj langsung. GeoPandas dan Osmium tidak dipasang karena snapshot sekecil ini tidak membutuhkannya.

## Kewajiban ODbL

- Atribusi "© OpenStreetMap contributors" tampil di halaman awal, peta besar, dan `/kredit` dengan tautan, serta di layar pemuatan. Di layar bermain, tautannya tampil enam detik setiap permainan dimulai atau dilanjutkan dan selama jeda, lalu memudar agar layar tetap bersih.
- Isi `public/maps` adalah basis data turunan. Bila game dipublikasikan, isi folder itu harus tetap tersedia di bawah ODbL 1.0. Snapshot dan skrip di repo ini cukup untuk memenuhi permintaan tersebut.
- Kode, model, dan tekstur bukan turunan basis data OSM dan boleh memakai lisensi lain.
