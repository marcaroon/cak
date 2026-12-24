# Ukuran jalan dan perabotnya (K17, belum selesai)

Bahan kerja K17. **Ukuran di game belum diubah**; tabel ini mencatat ukuran sekarang, dasar resminya, dan usulan perbaikannya. Dibaca pada 24 Desember 2026.

Dasar: **S** standar yang pasalnya sudah dibaca, **K** kutipan standar dari skripsi atau makalah (naskah aslinya belum dibaca), **C** cuplikan hasil pencarian saja, **T** taksiran.

| Benda | Di game sekarang | Dasar | Sumber | Usulan |
| --- | --- | --- | --- | --- |
| Garis putus-putus | 3 m, celah 5 m | S | PM 34/2014 Pasal 18 (2) dan (4), di bawah 60 km/jam | tetap |
| Lebar garis membujur | 0,12 sampai 0,15 m | S | PM 34/2014 Pasal 17 (3) dan 18 (3), minimal 0,10 m | tetap |
| Garis henti | 0,34 m | S | PM 34/2014 Pasal 24 (2), 0,20 sampai 0,30 m | 0,30 m |
| Panah lajur | 3,4 m | S | PM 34/2014 Pasal 32 (2), minimal 5 m | 5 m |
| Zebra cross | batang 3,2 × 0,48 m, celah 0,50 m | S | PM 34/2014 Pasal 41, panjang minimal 2,5 m, lebar 0,30 m, celah 0,30 sampai 0,60 m | lebar 0,30 m, celah 0,30 sampai 0,60 m |
| Tinggi kerb | 0,14 m | K | Pedoman 07/P/BM/2023 Tabel 2.1, arteri dan kolektor 0,15 sampai 0,20 m | 0,15 m atau lebih; periksa fisika mobil |
| Trotoar minimum | 1,2 m (perumahan) | S | Permen PUPR 5/2023 Pasal 29, minimal 1,85 m | 1,85 m di jalan utama |
| Trotoar menurut jalan | lihat bawah | K | Pedoman 07/P/BM/2023 Tabel 2.2: arteri 5 sampai 6 m, kolektor 3,5 sampai 4 m, lokal 2,5 sampai 4 m | per jalan |
| Lebar lajur | 2,5 sampai 3,5 m | T | tabel di lampiran Permen PUPR 5/2023 belum terbaca | tetap |
| Sisi bawah rambu | 2,01 m (dilarang parkir), 2,5 m (nama jalan) | S | PM 13/2014 Pasal 36, 1,75 sampai 2,65 m | tetap |
| Lampu merah di tepi jalan | 2,75 m | S | PM 49/2014 Pasal 35 (1), minimal 3 m | 3 m |
| Lampu merah di atas jalan | 5,35 m | S | PM 49/2014 Pasal 35 (4), minimal 5 m | tetap |
| Garis tengah lampu merah | belum diperiksa | S | PM 49/2014 Pasal 20 (4), 0,20 sampai 0,30 m | 0,30 m |
| Tiang lampu jalan | 7,2 sampai 7,96 m | S | SNI 7391:2008 Lampiran C (contoh): 11, 13, 15 m, lengan 2,8 m; Tabel 9 memuat tinggi 4 sampai 12 m | tentukan per kelas jalan |
| Jarak lampu jalan | 30 m | S | SNI 7391:2008 Tabel 9, tergantung lampu dan lebar jalan | tetap |
| Tiang listrik | 8,6 m di atas tanah | K | SPLN 1997: tiang 9, 11, 13 m menjadi 7,5, 9,2, 11 m di atas tanah | 9,2 m |
| Bangku | tinggi 0,44 m, panjang 1,56 m | K | Pedoman 07/P/BM/2023: tinggi 0,35 sampai 0,40 m, panjang 1,2 m, lebar 0,4 sampai 0,5 m | tinggi 0,40 m |
| Halte | 3,7 m, tinggi 2,58 m | C | makalah halte Medan: panjang minimal 4 m, lebar 2 m | 4 × 2 m |
| Jembatan penyeberangan | dek 5,6 m | K | Pedoman 07/P/BM/2023, minimal 5,1 m | tetap |
| Petak parkir | belum ada | C | 272/HK.105/DRJD/96: mobil 2,30 × 5,00 m, motor 0,75 × 2,00 m | pakai di lahan parkir |
| Pintu gedung | belum diperiksa | C | Permen PUPR 14/2017: lebar minimal 0,90 m utama, 0,80 m lainnya; tinggi tidak ditemukan | periksa |
| Pohon, pagar, gerobak | lihat `propGeometry.ts`, `yardProps.ts`, `furniture.ts` | T | tidak ditemukan angka resmi | tetap |

## Lebar trotoar per jalan

"Ruang" adalah jarak tepi aspal ke gedung menurut denah OSM, kuartil bawah dari titik setiap 5 m (kiri/kanan searah garis jalan). Angka negatif berarti aspal di game menabrak denah gedung. Usulan adalah **taksiran** dari ruang itu dan Tabel 2.2, kecuali yang diberi sumber.

| Jalan | Ruang kiri/kanan (m) | Usulan (m) | Catatan |
| --- | --- | --- | --- |
| Tunjungan | 3,5 / 2,3 | 4,8 | nilai yang sudah dipakai |
| Embong Malang | 3,3 / 5,4 | 5,0 | Dinas PU Bina Marga dan Pematusan di detik.com, 5 Agustus 2016: paling lebar 5 m |
| Jenderal Basuki Rachmat | 5,6 / 6,5 | 3,5 | C: kajian ITS menyebut 3 sampai 4 m; sebagian gedung menempel ke kerb |
| Genteng Kali | 3,6 / 7,7 | 3,5 | |
| Panglima Besar Sudirman | 6,3 / 7,1 | 4,0 | |
| Ambengan | 7,6 / 11,5 | 3,0 | |
| Bubutan | 0,3 / -0,4 | 1,85 | aspal 10,5 m terlalu lebar untuk ruangnya |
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

Bukan di titik (-18, 581) persis, tetapi di lahan parkir sekitar (13, 627), kira-kira 48 × 80 m. Lorong parkirnya digambar di OSM sebagai jalan `service` (way 1516824310, 1516824320, 1516824321, 1516824329), jadi tiap lorong mendapat kerb di kedua sisi dan sela 1 sampai 2,5 m di antaranya menjadi rumput. Dua tempat lebih kecil dengan kepadatan kerb serupa: (66, 1098) dan (-306, 390). Tanda `parking_aisle` tidak ada di way tersebut, jadi perlu dikenali dari bentuknya: sela sempit di antara jalan `service` disatukan menjadi satu lahan parkir tanpa kerb.

## Yang terlihat di foto sebelum

- Taman Apsari, Prestasi, Ekspresi, dan taman di Bambu Runcing hanya hamparan rumput kosong, tanpa jalan setapak, pohon, bangku, atau lampu.
- Basuki Rachmat dan Praban: di sebagian titik gedung menempel ke kerb tanpa trotoar.
- Pos polisi dari OSM ada di (18, -6), way 487567211; sekarang tampil sebagai gedung biasa.

## Sumber

[PM 34/2014](https://peraturan.bpk.go.id/Download/94412), [PM 49/2014](https://pasal.id/peraturan/permen/permenhub-no-pm49-tahun-2014), PM 13/2014 (pasal.id), [Permen PUPR 5/2023](https://peraturan.go.id/files/permen-pupr-no-5-tahun-2023.pdf), SNI 7391:2008, Pedoman 07/P/BM/2023 (lewat skripsi UM Surabaya), SPLN 1997 (lewat makalah ITP Padang), [detik.com 5 Agustus 2016](https://news.detik.com/berita/d-3269096/surabaya-punya-45-kilometer-trotoar-yang-nyaman-untuk-pejalan-kaki). Data ruang jalan: © OpenStreetMap contributors, ODbL 1.0.
