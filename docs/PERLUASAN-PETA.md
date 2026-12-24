# Pekerjaan untuk perluasan peta

Berkas ini dibuat oleh `npm run map:todo`. Jangan diubah dengan tangan; ubah catatannya di `tools/map/expansion`.

Setiap peningkatan di peta sekarang dicatat di sini, jadi wilayah baru tidak perlu direncanakan dari nol. Setelah peta wilayah baru dibangun, jalankan `npm run map:todo` lagi: yang otomatis sudah ikut, dan sisanya menjadi daftar kerja wilayah itu.

Wilayah yang diperiksa: **Surabaya Pusat: koridor Tunjungan**, versi `2026.12.23-4`.

## Ikut otomatis (9)

- **Jalan, arah, larangan belok, marka, lampu merah, dan GPS** (K0). Terbentuk sendiri dari data OSM wilayah baru. Lokasi: `tools/map/sbymap/roads.py, markings.py, traffic.py`.
- **Fasad, isi toko, atap, AC, balkon, noda, dan papan nama untuk gedung biasa** (K8). Gaya dipilih dari jenis, luas, dan jumlah lantai. Lokasi: `tools/map/sbymap/buildings.py, src/game/world/facadeTextures.ts`.
- **Pelataran, pagar, pot, tenda kaki lima, gapura, ubin pemandu, dan tiang** (K8). Dibuat dari denah persil dan trotoar. Lokasi: `tools/map/sbymap/yards.py, props.py`.
- **Lalu lintas, kendaraan parkir, dan kepadatan menurut jam** (K5). Membaca graph.json wilayah baru. Lokasi: `src/game/traffic`.
- **Warga di trotoar, penjual, orang duduk, dan reaksi terhadap tabrakan** (K3). Membaca trotoar dan perabot jalan di tiap potongan peta. Lokasi: `src/game/people`.
- **Hanya yang terlihat kamera yang digambar** (K8). Bekerja per potongan 256 m. Lokasi: `src/game/world/Visibility.ts`.
- **Dua puluh jenis kendaraan yang porsinya berbeda menurut tingkat jalan** (K14). Membaca kelas jalan OSM di graph.json wilayah baru. Bus dan truk hanya di jalan tertiary ke atas, becak dan sepeda di jalan kecil. Lokasi: `MIX dan minRank di src/game/traffic/fleet.ts`.
- **Kendaraan parkir berganti jenis sekelas yang sama besarnya** (K14). Bekerja pada daftar parkir enam jenis yang dihasilkan pipeline peta. Lokasi: `parkedKind di src/game/traffic/fleet.ts`.
- **Pelat L, debu, warna cat, dan muatan menurut golongan kendaraan** (K14). Dari benih tiap kendaraan. Kode wilayah pelat tertulis di FleetView.ts; ubah bila kota lain ditambah. Lokasi: `src/game/view/paints.ts, FleetView.ts`.

## Perlu data wilayah (8)

- [ ] **Tinggi gedung dari sumber, bukan taksiran** (K8). Isi tinggi dari sumber data, lalu periksa menara satu per satu. Lokasi: `tools/map/sbymap/buildings.py`.
  - 10.826 dari 11.107 gedung masih taksiran
- [ ] **Lebar trotoar jalan utama yang berbeda dari ukuran bawaan** (K8). Tulis lebarnya beserta sumbernya. SidewalkNet.ts masih menyebut Jalan Tunjungan langsung di kode. Lokasi: `sidewalkByName di tools/map/config.json, SidewalkNet.ts`.
  - Belum diukur (23): Jalan Genteng Kali, Jalan Jenderal Basuki Rachmat, Jalan Panglima Besar Sudirman, Jalan Ambengan, Jalan Bubutan, Jalan Embong Malang, Jalan Praban, Jalan Ngemplak, Jalan Yos Sudarso, Jalan Gubernur Suryo, Jalan Genteng Besar, Jalan Walikota Mustajab, Jalan Kedungdoro, Jalan Gemblongan, Jalan Pemuda, Jalan Embong Gayam, Jalan Blauran, Jalan Kranggan, Jalan Undaan Kulon, Jalan Undaan Wetan, Jalan Tidar, Jalan Kramat Gantung, Jalan Pahlawan
- [ ] **Lampu hias dan pohon khas satu jalan** (K8). Sekarang hanya Jalan Tunjungan, dan namanya tertulis di kode. Pindahkan ke config.json saat wilayah kedua ditambah. Lokasi: `tools/map/sbymap/props.py`.
- [ ] **Lebar sungai tanpa poligon dan tinggi muka air** (K0). Lebar bawaan 26 m hanya taksiran untuk Kali Mas. Lokasi: `river di tools/map/config.json`.
- [ ] **Kode kelurahan untuk prakiraan BMKG** (K0). Sekarang hanya Kelurahan Genteng. Tambahkan kode per wilayah. Lokasi: `src/lib/weather.ts`.
- [ ] **Kode trayek angkot, jurusannya, dan warna badannya** (K14). Sekarang lyn D, M, O, dan P di sekitar pusat kota. Tambahkan lyn yang benar-benar lewat di wilayah baru beserta sumbernya; warna sekarang masih taksiran. Lokasi: `LYN di src/game/view/paints.ts, ARTS di src/game/view/liveries.ts`.
- [ ] **Jurusan di papan depan bus kota** (K14). Sekarang Purabaya-Perak dan Benowo-Tunjungan. Sesuaikan dengan rute yang melewati wilayah baru. Lokasi: `ARTS di src/game/view/liveries.ts, artOf di paints.ts`.
- [ ] **Becak dan sepeda di kawasan yang memang ramai becak** (K14). Porsinya sekarang hanya menurut tingkat jalan. Untuk Kota Lama, pasar, dan stasiun, tambahkan porsi per kawasan dengan sumber. Lokasi: `MIX di src/game/traffic/fleet.ts`.

## Dibuat satu per satu (3)

- [ ] **Bangunan yang dikenali orang dibuat dari foto rujukan berlisensi terbuka** (K1). Pilih bangunan yang menghadap jalan utama, kumpulkan foto, lalu modelkan di atas denah OSM. Lokasi: `tools/models/facades.py, landmarks.py, dan facades di tools/map/config.json`.
  - Belum dibuat khusus (45): Amaris Hotel, Aria Centra Hotel, BG Junction, Balai Kota Surabaya, Balai Pemuda, Bisanta Bidakara Hotel, Cleo Business Hotel Walikota Mustajab, Cleo Hotel, DoubleTree by Hilton Surabaya, Grand Dafam Hotel, Grand Surabaya Hotel, Hotel 88, Hotel Bekizaar, Hotel Cendana, Hotel Ibis Basuki Rahmat, Hotel Platinum Surabaya, Hotel Tanjung Surabaya, Hotel Wyndham Surabaya, JW Marriott Hotel Surabaya, Kampi Hotel, Kantor Kecamatan Bubutan, Kantor Pemerintahan Kota Surabaya, Leedon Hotel & Suites Surabaya, MEX, Midtown Hotel, Museum Pendidikan, Nite And Day Hotel Kedungdoro, Pasar Blauran Baru, Pasar Genteng Baru Surabaya, Pasar Kaliasin, Pasar Kedungsari, Pasar Tunjungan, Perpustakaan Umum, Royal Regal Hotel, Rumah Kelahiran Bung Karno, Sheraton, Surabaya Plaza, Surabaya Suites Hotel, Swiss-Belinn, The Empire Palace, Tunjungan Electronic Centre, Tunjungan Hotel, Tunjungan Plaza, World Trade Center, Yello
- [ ] **Keterangan sejarah dan kalimat warga tentang tempat di sekitarnya** (C3). Tulis dengan sumber sejarah yang disebutkan. Lokasi: `src/game/people/dialog.ts`.
- [ ] **Rute Kejar Waktu** (K0). Satu rute legal per wilayah, lalu jalankan map:validate. Lokasi: `routes di tools/map/config.json`.
