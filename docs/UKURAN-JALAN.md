# Ukuran jalan dan perabotnya (K17)

Tabel ini salinan dari `src/game/world/streetSizes.json`, satu-satunya tempat ukuran ditulis. Game dan pipeline peta membacanya, dan `tests/unit/sizes.test.ts` serta `tools/map/tests/test_sizes.py` mengukur bentuk yang benar-benar digambar. Sumber dibaca pada 24 Desember 2026.

Dasar: **standar** pasalnya sudah dibaca, **kutipan** dikutip skripsi atau berita (naskah aslinya belum dibaca), **cuplikan** hanya terbaca di hasil pencarian, **taksiran** tanpa sumber.

| Benda | Ukuran (m) | Rentang aturan | Dasar | Sumber | Catatan |
| --- | --- | --- | --- | --- | --- |
| Lebar lajur jalan utama | 3,25 | 2,75 sampai 3,5 | taksiran |  | dipakai bila OSM tidak mencatat lebarnya |
| Lebar lajur jalan perumahan | 3 | 2,5 sampai 3,5 | taksiran |  | dipakai bila OSM tidak mencatat lebarnya |
| Panjang garis putus-putus | 3 | tepat 3 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 18 (2) | kecepatan di bawah 60 km/jam |
| Celah garis putus-putus | 5 | tepat 5 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 18 (4) |  |
| Lebar garis lajur | 0,13 | minimal 0,1 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 18 (3) |  |
| Lebar garis tepi | 0,12 | minimal 0,1 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 17 (3) |  |
| Lebar garis tengah utuh | 0,15 | minimal 0,1 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 17 (3) |  |
| Lebar garis henti | 0,3 | 0,2 sampai 0,3 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 24 (2) |  |
| Panjang panah lajur | 5 | minimal 5 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 32 (2) |  |
| Panjang batang zebra cross | 3,2 | minimal 2,5 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 41 |  |
| Lebar batang zebra cross | 0,3 | tepat 0,3 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 41 |  |
| Celah batang zebra cross | 0,5 | 0,3 sampai 0,6 | standar | Peraturan Menteri Perhubungan PM 34 Tahun 2014 tentang Marka Jalan, Pasal 41 |  |
| Lebar petak parkir mobil | 2,3 | minimal 2,3 | cuplikan | Keputusan Dirjen Perhubungan Darat 272/HK.105/DRJD/96 tentang parkir, hanya cuplikan pencarian |  |
| Panjang petak parkir mobil | 5 | minimal 5 | cuplikan | Keputusan Dirjen Perhubungan Darat 272/HK.105/DRJD/96 tentang parkir, hanya cuplikan pencarian |  |
| Lebar petak parkir motor | 0,75 | minimal 0,75 | cuplikan | Keputusan Dirjen Perhubungan Darat 272/HK.105/DRJD/96 tentang parkir, hanya cuplikan pencarian |  |
| Panjang petak parkir motor | 2 | minimal 2 | cuplikan | Keputusan Dirjen Perhubungan Darat 272/HK.105/DRJD/96 tentang parkir, hanya cuplikan pencarian |  |
| Tinggi kerb dari aspal | 0,16 | 0,15 sampai 0,2 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya, Tabel 2.1, arteri dan kolektor |  |
| Lebar puncak kerb | 0,2 |  | taksiran |  |  |
| Trotoar tersempit di jalan utama bernama | 1,85 | minimal 1,85 | standar | Peraturan Menteri PUPR Nomor 5 Tahun 2023 tentang Persyaratan Teknis Jalan, Pasal 29 |  |
| Lebar jalur ubin pemandu | 0,3 |  | taksiran |  |  |
| Jarak terdekat jalur pemandu dari tepi aspal | 1,85 | minimal 0,6 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya | pedoman meminta ruang bebas 0,60 m; di sini lebih jauh supaya bebas dari pohon dan tiang, sampai 2,35 m di trotoar lebar |
| Jarak tiang papan nama jalan dari aspal | 0,8 |  | taksiran |  |  |
| Sisi bawah rambu dilarang parkir dari trotoar | 2,01 | 1,75 sampai 2,65 | standar | Peraturan Menteri Perhubungan PM 13 Tahun 2014 tentang Rambu Lalu Lintas, Pasal 36 |  |
| Garis tengah rambu dilarang parkir | 0,58 |  | taksiran |  |  |
| Sisi bawah papan nama jalan dari trotoar | 2,4 | 1,75 sampai 2,65 | standar | Peraturan Menteri Perhubungan PM 13 Tahun 2014 tentang Rambu Lalu Lintas, Pasal 36 |  |
| Panjang papan nama jalan | 1,84 |  | taksiran |  |  |
| Tinggi papan nama jalan | 0,445 |  | taksiran |  |  |
| Sisi bawah lampu merah di tepi jalan | 3 | minimal 3 | standar | Peraturan Menteri Perhubungan PM 49 Tahun 2014 tentang Alat Pemberi Isyarat Lalu Lintas, Pasal 35 (1) |  |
| Sisi bawah lampu merah di atas jalan | 5 | minimal 5 | standar | Peraturan Menteri Perhubungan PM 49 Tahun 2014 tentang Alat Pemberi Isyarat Lalu Lintas, Pasal 35 (4) |  |
| Garis tengah lampu merah | 0,28 | 0,2 sampai 0,3 | standar | Peraturan Menteri Perhubungan PM 49 Tahun 2014 tentang Alat Pemberi Isyarat Lalu Lintas, Pasal 20 (4) |  |
| Jarak kotak lampu merah dari tepi jalan | 0,6 | minimal 0,6 | standar | Peraturan Menteri Perhubungan PM 49 Tahun 2014 tentang Alat Pemberi Isyarat Lalu Lintas, Pasal 35 |  |
| Tinggi lampu jalan biasa | 8 | 4 sampai 12 | standar | SNI 7391:2008 Spesifikasi penerangan jalan di kawasan perkotaan, Tabel 9 | rentang dari SNI, tinggi pastinya taksiran |
| Lengan lampu jalan biasa | 2,2 |  | taksiran |  |  |
| Tinggi lampu jalan primer | 11 | 11 sampai 15 | standar | SNI 7391:2008 Spesifikasi penerangan jalan di kawasan perkotaan, Lampiran C, contoh 11, 13, dan 15 m |  |
| Lengan lampu jalan primer | 2,8 | tepat 2,8 | standar | SNI 7391:2008 Spesifikasi penerangan jalan di kawasan perkotaan, Lampiran C, contoh |  |
| Tinggi lampu hias Jalan Tunjungan | 5,25 |  | taksiran |  | dikira dari foto rujukan |
| Tinggi lampu taman dan pejalan kaki | 4 | maksimal 4 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Jarak lampu jalan biasa | 30 | 20 sampai 60 | standar | SNI 7391:2008 Spesifikasi penerangan jalan di kawasan perkotaan, Tabel 9 | rentang dari SNI, jarak pastinya taksiran |
| Jarak lampu jalan primer | 36 | 20 sampai 60 | standar | SNI 7391:2008 Spesifikasi penerangan jalan di kawasan perkotaan, Tabel 9 | rentang dari SNI, jarak pastinya taksiran |
| Tinggi tiang listrik di atas tanah | 7,5 | 7,5 sampai 11 | kutipan | SPLN 1997 tentang tiang listrik, dibaca lewat makalah ITP Padang | tiang 9 m, sebagian ditanam |
| Tinggi dudukan bangku | 0,4 | 0,35 sampai 0,4 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Panjang bangku | 1,2 | minimal 1,2 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Lebar dudukan bangku | 0,42 | 0,4 sampai 0,5 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Tinggi tempat sampah | 0,88 | maksimal 0,9 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya | pedoman mengatur tinggi lubangnya |
| Tinggi bolard | 0,7 | 0,6 sampai 1,2 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Jarak bolard dari tepi aspal | 0,45 | minimal 0,3 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Panjang atap halte | 4 | minimal 4 | cuplikan | Makalah kajian halte di Medan yang mengutip pedoman halte, hanya cuplikan pencarian |  |
| Lebar atap halte | 2 | minimal 2 | cuplikan | Makalah kajian halte di Medan yang mengutip pedoman halte, hanya cuplikan pencarian |  |
| Tinggi atap halte | 2,58 |  | taksiran |  |  |
| Ruang bebas di bawah jembatan penyeberangan | 5,4 | minimal 5,1 | kutipan | Pedoman 07/P/BM/2023 Perencanaan Teknis Fasilitas Pejalan Kaki, dibaca lewat skripsi Universitas Muhammadiyah Surabaya |  |
| Lebar jalan setapak taman | 1,85 | minimal 1,85 | standar | Peraturan Menteri PUPR Nomor 5 Tahun 2023 tentang Persyaratan Teknis Jalan, Pasal 29 | memakai lebar trotoar minimum |
| Jarak batang pohon dari aspal | 1,05 |  | taksiran |  |  |
| Jarak antarpohon di tepi jalan | 15 |  | taksiran |  |  |
| Tinggi pohon peneduh | 9 |  | taksiran |  |  |
| Tinggi tabebuya | 7,2 |  | taksiran |  |  |
| Tinggi palem | 10,6 |  | taksiran |  |  |
| Lebar pintu depan rumah | 1,19 | minimal 0,9 | cuplikan | Peraturan Menteri PUPR Nomor 14 Tahun 2017 tentang Kemudahan Bangunan Gedung, hanya cuplikan pencarian |  |
| Tinggi pintu depan rumah | 2,2 |  | taksiran |  |  |
| Tinggi pagar besi | 1,58 |  | taksiran |  |  |
| Tinggi pagar tembok | 1,83 |  | taksiran |  |  |
| Tinggi pagar hidup | 1,12 |  | taksiran |  |  |
| Tinggi pagar seng | 2,1 |  | taksiran |  |  |
| Tinggi tembok tepi sungai dari jalan | 0,95 | minimal 0,9 | taksiran |  |  |
| Tinggi gerobak dengan atapnya | 2,2 |  | taksiran |  |  |
| Panjang atap gerobak | 2,04 |  | taksiran |  |  |
| Puncak papan reklame | 8,45 |  | taksiran |  |  |
| Tinggi kerucut parkir | 0,64 |  | taksiran |  |  |

## Lebar trotoar per jalan

"Ruang" adalah jarak tepi aspal ke gedung menurut denah OSM, kuartil bawah dari titik setiap 5 m (kiri/kanan searah garis jalan). Angka negatif berarti aspal di game menabrak denah gedung. Lebar yang dipakai adalah **taksiran** dari ruang itu dan Tabel 2.2, kecuali yang diberi sumber.

| Jalan | Ruang kiri/kanan (m) | Dipakai (m) | Catatan |
| --- | --- | --- | --- |
| Tunjungan | 3,5 / 2,3 | 4,8 | nilai yang sudah dipakai |
| Embong Malang | 3,3 / 5,4 | 5,0 | K: Dinas PU Bina Marga dan Pematusan di detik.com, 5 Agustus 2016: paling lebar 5 m |
| Jenderal Basuki Rachmat | 5,6 / 6,5 | 3,5 | C: kajian ITS menyebut 3 sampai 4 m; sebagian gedung menempel ke kerb |
| Genteng Kali | 3,6 / 7,7 | 3,5 | |
| Panglima Besar Sudirman | 6,3 / 7,1 | 4,0 | |
| Ambengan | 7,6 / 11,5 | 3,0 | |
| Bubutan | 0,3 / -0,4 | 1,85 | lajur disempitkan 3,5 m menjadi 3 m, aspal 10,5 m menjadi 9 m |
| Praban | 8,7 / 1,7 | 2,0 | |
| Ngemplak | tidak ada gedung dekat | 2,75 | |
| Yos Sudarso | 10,5 / 11,1 | 3,5 | |
| Gubernur Suryo | 6,8 / 4,7 | 4,0 | |
| Genteng Besar | 3,3 / 1,2 | 2,0 | |
| Walikota Mustajab | 7,8 / 5,9 | 3,5 | |
| Kedungdoro | 5,1 / 13,7 | 3,0 | |
| Gemblongan | 4,5 / 3,4 | 3,4 | |
| Pemuda | 6,3 / tidak ada | 4,0 | OSM: trotoar di kedua sisi |
| Embong Gayam | 11,1 / 8,5 | 2,5 | |
| Blauran | 10,2 / 5,7 | 3,5 | |
| Kranggan | 9,9 / 1,0 | 2,0 | |
| Undaan Kulon | 7,5 / tidak ada | 3,0 | |
| Undaan Wetan | 9,2 / tidak ada | 3,0 | |
| Tidar | 5,7 / 11,8 | 3,0 | |
| Kramat Gantung | tidak ada / 1,2 | 1,85 | |
| Pahlawan | 6,1 / 2,3 | 2,3 | |

## Hamparan kerb hitam-putih

Bukan di titik (-18, 581) persis, tetapi di lahan parkir sekitar (13, 627), kira-kira 48 × 80 m. Lorong parkirnya digambar di OSM sebagai jalan `service` (way 1516824310, 1516824320, 1516824321, 1516824329), jadi tiap lorong mendapat kerb di kedua sisi dan sela 1 sampai 2,5 m di antaranya menjadi rumput. Dua tempat lebih kecil dengan kepadatan kerb serupa: (66, 1098) dan (-306, 390). Tanda `parking_aisle` tidak ada di way tersebut, jadi dikenali dari bentuknya: sela sempit di antara jalan `service` disatukan menjadi satu lahan parkir tanpa kerb.

Perbaikannya: `parking_lots` di `surfaces.py`, dengan garis petak di `markings.py`.

## Yang terlihat di foto sebelum

- Taman Apsari, Prestasi, Ekspresi, dan taman di Bambu Runcing hanya hamparan rumput kosong, tanpa jalan setapak, pohon, bangku, atau lampu.
- Basuki Rachmat dan Praban: di sebagian titik gedung menempel ke kerb tanpa trotoar.
- Pos polisi dari OSM ada di (18, -6), way 487567211; sebelumnya tampil sebagai gedung biasa.

## Sumber

[PM 34/2014](https://peraturan.bpk.go.id/Download/94412), [PM 49/2014](https://pasal.id/peraturan/permen/permenhub-no-pm49-tahun-2014), PM 13/2014 (pasal.id), [Permen PUPR 5/2023](https://peraturan.go.id/files/permen-pupr-no-5-tahun-2023.pdf), SNI 7391:2008, Pedoman 07/P/BM/2023 (lewat skripsi UM Surabaya), SPLN 1997 (lewat makalah ITP Padang), [detik.com 5 Agustus 2016](https://news.detik.com/berita/d-3269096/surabaya-punya-45-kilometer-trotoar-yang-nyaman-untuk-pejalan-kaki). Data ruang jalan: © OpenStreetMap contributors, ODbL 1.0.
