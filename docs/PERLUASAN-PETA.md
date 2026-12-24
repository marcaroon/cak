# Pekerjaan untuk perluasan peta

Berkas ini dibuat oleh `npm run map:todo`. Jangan diubah dengan tangan; ubah catatannya di `tools/map/expansion`.

Setiap peningkatan di peta sekarang dicatat di sini, jadi wilayah baru tidak perlu direncanakan dari nol. Setelah peta wilayah baru dibangun, jalankan `npm run map:todo` lagi: yang otomatis sudah ikut, dan sisanya menjadi daftar kerja wilayah itu.

Wilayah yang diperiksa: **Surabaya Pusat: koridor Tunjungan**, versi `2026.12.23-4-k17`.

## Ikut otomatis (12)

- **Jalan, arah, larangan belok, marka, lampu merah, dan GPS** (K0). Terbentuk sendiri dari data OSM wilayah baru. Lokasi: `tools/map/sbymap/roads.py, markings.py, traffic.py`.
- **Fasad, isi toko, atap, AC, balkon, noda, dan papan nama untuk gedung biasa** (K8). Gaya dipilih dari jenis, luas, dan jumlah lantai. Lokasi: `tools/map/sbymap/buildings.py, src/game/world/facadeTextures.ts`.
- **Pelataran, pagar, pot, tenda kaki lima, gapura, ubin pemandu, dan tiang** (K8). Dibuat dari denah persil dan trotoar. Lokasi: `tools/map/sbymap/yards.py, props.py`.
- **Lalu lintas, kendaraan parkir, dan kepadatan menurut jam** (K5). Membaca graph.json wilayah baru. Lokasi: `src/game/traffic`.
- **Warga di trotoar, penjual, orang duduk, dan reaksi terhadap tabrakan** (K3). Membaca trotoar dan perabot jalan di tiap potongan peta. Lokasi: `src/game/people`.
- **Hanya yang terlihat kamera yang digambar** (K8). Bekerja per potongan 256 m. Lokasi: `src/game/world/Visibility.ts`.
- **Marka, zebra cross, kerb, rambu, tiang, lampu, halte, dan bangku memakai satu tabel ukuran bersumber** (K17). Dibaca game dan pipeline peta; tes menolak ukuran yang berubah diam-diam. Lokasi: `src/game/world/streetSizes.json`.
- **Lorong parkir yang berjajar menjadi satu lahan bergaris petak, bukan hamparan kerb** (K17). Sela antarlorong service sampai 5,6 m disatukan. Lokasi: `parking_lots di tools/map/sbymap/surfaces.py`.
- **Median dan pulau jalan ditanami semak dan pohon** (K17). Ujung dekat zebra cross dibiarkan terbuka. Lokasi: `_plant_medians di tools/map/sbymap/parks.py`.
- **Tanah kosong di depan gedung di jalan utama menjadi semen atau rumput** (K17). Lahan tanpa bangunan tetap dibiarkan kosong. Lokasi: `tidy_frontage di tools/map/sbymap/parks.py`.
- **Tutup bak kontrol, tambalan galian, bolard di zebra cross, dan papan nama jalan kecil** (K17). Diletakkan aturan dengan acakan tetap; bukan survei. Lokasi: `tools/map/sbymap/props.py dan markings.py`.
- **Asap knalpot, debu, daun gugur, merpati, dan genangan setelah hujan** (K17). Mengikuti pohon, kendaraan, dan cuaca di sekitar pemain. Lokasi: `src/game/view/Ambience.ts dan materials.ts`.

## Perlu data wilayah (7)

- [ ] **Tinggi gedung dari sumber, bukan taksiran** (K8). Isi tinggi dari sumber data, lalu periksa menara satu per satu. Lokasi: `tools/map/sbymap/buildings.py`.
  - 10.823 dari 11.104 gedung masih taksiran
- [ ] **Lebar trotoar jalan utama yang berbeda dari ukuran bawaan** (K8). Tulis lebarnya beserta sumbernya, atau tandai taksiran. Pejalan kaki membacanya dari peta. Lokasi: `streets di tools/map/config.json`.
- [ ] **Lampu hias dan pohon khas satu jalan** (K8). Isi `lamps` dan `lively` pada jalannya. Lokasi: `streets di tools/map/config.json`.
- [ ] **Lebar sungai tanpa poligon dan tinggi muka air** (K0). Lebar bawaan 26 m hanya taksiran untuk Kali Mas. Lokasi: `river di tools/map/config.json`.
- [ ] **Kode kelurahan untuk prakiraan BMKG** (K0). Sekarang hanya Kelurahan Genteng. Tambahkan kode per wilayah. Lokasi: `src/lib/weather.ts`.
- [ ] **Taman dengan jalan setapak, pohon, bangku, lampu, dan papan nama** (K17). Batas dan jalur OSM ikut otomatis. Isi `skip` untuk taman yang dibuat sendiri dan `plazas` untuk lapangan di tengah taman, lalu periksa dari foto. Lokasi: `tools/map/sbymap/parks.py dan parks di tools/map/config.json`.
- [ ] **Pos polisi** (K17). Hanya yang tercatat di OSM sebagai amenity=police di bawah 70 m2. Tambahkan yang belum tercatat bila ada sumbernya. Lokasi: `police_posts di tools/map/sbymap/parks.py`.

## Dibuat satu per satu (3)

- [ ] **Bangunan yang dikenali orang dibuat dari foto rujukan berlisensi terbuka** (K1). Pilih bangunan yang menghadap jalan utama, kumpulkan foto, lalu modelkan di atas denah OSM. Lokasi: `tools/models/facades.py, landmarks.py, dan facades di tools/map/config.json`.
  - Belum dibuat khusus (45): Amaris Hotel, Aria Centra Hotel, BG Junction, Balai Kota Surabaya, Balai Pemuda, Bisanta Bidakara Hotel, Cleo Business Hotel Walikota Mustajab, Cleo Hotel, DoubleTree by Hilton Surabaya, Grand Dafam Hotel, Grand Surabaya Hotel, Hotel 88, Hotel Bekizaar, Hotel Cendana, Hotel Ibis Basuki Rahmat, Hotel Platinum Surabaya, Hotel Tanjung Surabaya, Hotel Wyndham Surabaya, JW Marriott Hotel Surabaya, Kampi Hotel, Kantor Kecamatan Bubutan, Kantor Pemerintahan Kota Surabaya, Leedon Hotel & Suites Surabaya, MEX, Midtown Hotel, Museum Pendidikan, Nite And Day Hotel Kedungdoro, Pasar Blauran Baru, Pasar Genteng Baru Surabaya, Pasar Kaliasin, Pasar Kedungsari, Pasar Tunjungan, Perpustakaan Umum, Royal Regal Hotel, Rumah Kelahiran Bung Karno, Sheraton, Surabaya Plaza, Surabaya Suites Hotel, Swiss-Belinn, The Empire Palace, Tunjungan Electronic Centre, Tunjungan Hotel, Tunjungan Plaza, World Trade Center, Yello
- [ ] **Keterangan sejarah dan kalimat warga tentang tempat di sekitarnya** (C3). Tulis dengan sumber sejarah yang disebutkan. Lokasi: `src/game/people/dialog.ts`.
- [ ] **Rute Kejar Waktu** (K0). Satu rute legal per wilayah, lalu jalankan map:validate. Lokasi: `routes di tools/map/config.json`.
