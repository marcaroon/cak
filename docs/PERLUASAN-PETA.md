# Pekerjaan untuk perluasan peta

Berkas ini dibuat oleh `npm run map:todo`. Jangan diubah dengan tangan; ubah catatannya di `tools/map/expansion`.

Setiap peningkatan di peta sekarang dicatat di sini, jadi wilayah baru tidak perlu direncanakan dari nol. Setelah peta wilayah baru dibangun, jalankan `npm run map:todo` lagi: yang otomatis sudah ikut, dan sisanya menjadi daftar kerja wilayah itu.

Wilayah yang diperiksa: **Surabaya Pusat: koridor Tunjungan**, versi `2026.12.23-4`.

## Ikut otomatis (11)

- **Jalan, arah, larangan belok, marka, lampu merah, dan GPS** (K0). Terbentuk sendiri dari data OSM wilayah baru. Lokasi: `tools/map/sbymap/roads.py, markings.py, traffic.py`.
- **Fasad, isi toko, atap, AC, balkon, noda, dan papan nama untuk gedung biasa** (K8). Gaya dipilih dari jenis, luas, dan jumlah lantai. Lokasi: `tools/map/sbymap/buildings.py, src/game/world/facadeTextures.ts`.
- **Pelataran, pagar, pot, tenda kaki lima, gapura, ubin pemandu, dan tiang** (K8). Dibuat dari denah persil dan trotoar. Lokasi: `tools/map/sbymap/yards.py, props.py`.
- **Lalu lintas, kendaraan parkir, dan kepadatan menurut jam** (K5). Membaca graph.json wilayah baru. Lokasi: `src/game/traffic`.
- **Warga di trotoar, penjual, orang duduk, dan reaksi terhadap tabrakan** (K3). Membaca trotoar dan perabot jalan di tiap potongan peta. Lokasi: `src/game/people`.
- **Hanya yang terlihat kamera yang digambar** (K8). Bekerja per potongan 256 m. Lokasi: `src/game/world/Visibility.ts`.
- **Urusan warga menurut jam dan tempat: kerja, sekolah, pasar, makan siang, masjid, nongkrong, jalan-jalan, lari pagi, dan menyapu** (K15). Tujuan dibaca dari daftar tempat di graph.json. Jam dan jenis tempat baru cukup ditambah di tabel HABITS. Lokasi: `src/game/people/routine.ts`.
- **Rute warga dan penyeberangan di zebra cross atau di mulut jalan kecil** (K15). Zebra cross dibaca dari graph.json; mulut jalan sampai 9 m lebar ikut dipakai. Lokasi: `src/game/people/journey.ts, crossing.ts`.
- **Juru parkir, satpam, dan pangkalan ojek** (K15). Dibaca dari jajaran motor parkir serta letak hotel, kantor, dan pasar. Kata kunci tempat ramai ada di CUSTOM. Lokasi: `src/game/people/workplaces.ts`.
- **Penjual melayani, antrean di gerobak, dan orang makan di tenda** (K15). Peran dibaca dari letak orang terhadap gerobak. Bila ukuran gerobak di furniture.ts berubah, sesuaikan LINE dan roleAt. Lokasi: `src/game/people/stalls.ts, workers.ts, roleAt di workplaces.ts`.
- **Warga berpayung atau berteduh di emperan saat hujan** (K15). Tembok dicari dari collider gedung di sekitar trotoar. Lokasi: `src/game/people/shelter.ts`.

## Perlu data wilayah (7)

- [ ] **Tinggi gedung dari sumber, bukan taksiran** (K8). Isi tinggi dari sumber data, lalu periksa menara satu per satu. Lokasi: `tools/map/sbymap/buildings.py`.
  - 10.826 dari 11.107 gedung masih taksiran
- [ ] **Lebar trotoar jalan utama yang berbeda dari ukuran bawaan** (K8). Tulis lebarnya beserta sumbernya. SidewalkNet.ts masih menyebut Jalan Tunjungan langsung di kode. Lokasi: `sidewalkByName di tools/map/config.json, SidewalkNet.ts`.
  - Belum diukur (23): Jalan Genteng Kali, Jalan Jenderal Basuki Rachmat, Jalan Panglima Besar Sudirman, Jalan Ambengan, Jalan Bubutan, Jalan Embong Malang, Jalan Praban, Jalan Ngemplak, Jalan Yos Sudarso, Jalan Gubernur Suryo, Jalan Genteng Besar, Jalan Walikota Mustajab, Jalan Kedungdoro, Jalan Gemblongan, Jalan Pemuda, Jalan Embong Gayam, Jalan Blauran, Jalan Kranggan, Jalan Undaan Kulon, Jalan Undaan Wetan, Jalan Tidar, Jalan Kramat Gantung, Jalan Pahlawan
- [ ] **Lampu hias dan pohon khas satu jalan** (K8). Sekarang hanya Jalan Tunjungan, dan namanya tertulis di kode. Pindahkan ke config.json saat wilayah kedua ditambah. Lokasi: `tools/map/sbymap/props.py`.
- [ ] **Lebar sungai tanpa poligon dan tinggi muka air** (K0). Lebar bawaan 26 m hanya taksiran untuk Kali Mas. Lokasi: `river di tools/map/config.json`.
- [ ] **Kode kelurahan untuk prakiraan BMKG** (K0). Sekarang hanya Kelurahan Genteng. Tambahkan kode per wilayah. Lokasi: `src/lib/weather.ts`.
- [ ] **Masjid dan musala dikenali dari namanya untuk waktu salat** (K15). Tempat ibadah tanpa kata masjid atau musala di OSM tidak didatangi. Lengkapi namanya, dan sesuaikan PRAYERS bila wilayahnya jauh dari Surabaya. Lokasi: `mosque dan PRAYERS di src/game/people/routine.ts`.
- [ ] **Warna seragam pekerja dan pelajar** (K15). Seragam petugas kebersihan dan parkir berbeda di tiap kota. Model warga baru perlu satu baris di CLOTH. Lokasi: `src/game/people/outfits.ts`.

## Dibuat satu per satu (3)

- [ ] **Bangunan yang dikenali orang dibuat dari foto rujukan berlisensi terbuka** (K1). Pilih bangunan yang menghadap jalan utama, kumpulkan foto, lalu modelkan di atas denah OSM. Lokasi: `tools/models/facades.py, landmarks.py, dan facades di tools/map/config.json`.
  - Belum dibuat khusus (45): Amaris Hotel, Aria Centra Hotel, BG Junction, Balai Kota Surabaya, Balai Pemuda, Bisanta Bidakara Hotel, Cleo Business Hotel Walikota Mustajab, Cleo Hotel, DoubleTree by Hilton Surabaya, Grand Dafam Hotel, Grand Surabaya Hotel, Hotel 88, Hotel Bekizaar, Hotel Cendana, Hotel Ibis Basuki Rahmat, Hotel Platinum Surabaya, Hotel Tanjung Surabaya, Hotel Wyndham Surabaya, JW Marriott Hotel Surabaya, Kampi Hotel, Kantor Kecamatan Bubutan, Kantor Pemerintahan Kota Surabaya, Leedon Hotel & Suites Surabaya, MEX, Midtown Hotel, Museum Pendidikan, Nite And Day Hotel Kedungdoro, Pasar Blauran Baru, Pasar Genteng Baru Surabaya, Pasar Kaliasin, Pasar Kedungsari, Pasar Tunjungan, Perpustakaan Umum, Royal Regal Hotel, Rumah Kelahiran Bung Karno, Sheraton, Surabaya Plaza, Surabaya Suites Hotel, Swiss-Belinn, The Empire Palace, Tunjungan Electronic Centre, Tunjungan Hotel, Tunjungan Plaza, World Trade Center, Yello
- [ ] **Keterangan sejarah dan kalimat warga tentang tempat di sekitarnya** (C3). Tulis dengan sumber sejarah yang disebutkan. Lokasi: `src/game/people/dialog.ts`.
- [ ] **Rute Kejar Waktu** (K0). Satu rute legal per wilayah, lalu jalankan map:validate. Lokasi: `routes di tools/map/config.json`.
