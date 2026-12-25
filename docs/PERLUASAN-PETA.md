# Pekerjaan untuk perluasan peta

Berkas ini dibuat oleh `npm run map:todo`. Jangan diubah dengan tangan; ubah catatannya di `tools/map/expansion`.

Setiap peningkatan di peta sekarang dicatat di sini, jadi wilayah baru tidak perlu direncanakan dari nol. Setelah peta wilayah baru dibangun, jalankan `npm run map:todo` lagi: yang otomatis sudah ikut, dan sisanya menjadi daftar kerja wilayah itu.

Wilayah yang diperiksa: **Surabaya Pusat: koridor Tunjungan**, versi `2026.12.25-1`.

## Ikut otomatis (32)

- **Jalan, arah, larangan belok, marka, lampu merah, dan GPS** (K0). Terbentuk sendiri dari data OSM wilayah baru. Lokasi: `tools/map/sbymap/roads.py, markings.py, traffic.py`.
- **Fasad, isi toko, atap, AC, balkon, noda, dan papan nama untuk gedung biasa** (K8). Gaya dipilih dari jenis, luas, dan jumlah lantai. Lokasi: `tools/map/sbymap/buildings.py, src/game/world/facadeTextures.ts`.
- **Pelataran, pagar, pot, tenda kaki lima, gapura, ubin pemandu, dan tiang** (K8). Dibuat dari denah persil dan trotoar. Lokasi: `tools/map/sbymap/yards.py, props.py`.
- **Lalu lintas, kendaraan parkir, dan kepadatan menurut jam** (K5). Membaca graph.json wilayah baru. Lokasi: `src/game/traffic`.
- **Warga di trotoar, penjual, orang duduk, dan reaksi terhadap tabrakan** (K3). Membaca trotoar dan perabot jalan di tiap potongan peta. Lokasi: `src/game/people`.
- **Hanya yang terlihat kamera yang digambar** (K8). Bekerja per potongan 256 m. Lokasi: `src/game/world/Visibility.ts`.
- **Gedung 26 m ke atas terlihat dari seluruh kota, di luar jangkauan potongan peta** (K12). Dibuat dari gedung wilayah baru saat peta dibangun. Bila jumlahnya melewati beberapa ratus, naikkan batas tinggi di export.skyline. Lokasi: `skyline di manifest.json, src/game/world/distantSkyline.ts`.
- **Bentuk khas masjid, gereja, klenteng, pasar, sekolah, hotel, kantor pemerintah, bank, dealer, dan minimarket** (K12). Jenisnya dari tag OSM, termasuk titik usaha di dalam denah dan lahan di sekelilingnya. Gedung yang belum bertag tampil sebagai gedung biasa. Lokasi: `tools/map/sbymap/uses.py, src/game/world/publicForms.ts`.
- **Rumah pengisi, teras, kanopi, pagar, dan tembok penutup celah di sepanjang gang** (K13). Dibuat dari gang, jalan kecil, dan jalan setapak OSM. Letak rumah pengisi karangan yang wajar, bukan survei. Lokasi: `tools/map/sbymap/alleys.py, src/game/world/homes.ts`.
- **Isi gang: motor, pot, jemuran, kursi, sangkar burung, warung, pos kamling, musala, selokan, polisi tidur, tiang, dan kabel rendah** (K13). Ditebar dengan acakan tetap menurut watak gang, dan lajur jalan kaki dijaga kosong. Lokasi: `tools/map/sbymap/alleys.py, src/game/world/alleyProps.ts`.
- **Gapura dengan nama gang** (K13). Namanya dari nama jalan OSM, jadi gang tanpa nama tidak mendapat gapura baru. Lokasi: `gateways di tools/map/sbymap/alleys.py`.
- **Pot, jeruji, kursi, dan benda kecil lain hanya digambar dari dekat, dan tiang tabrakan hanya dipasang di sekitar pemain** (K13). Berlaku untuk semua potongan peta. Perabot jenis baru yang kecil didaftarkan di SMALL_THINGS (furniture.ts) atau SMALL_STRIPS (yardProps.ts); tanpa itu ia ikut digambar dari jauh dan memberatkan. Lokasi: `src/game/world/cells.ts, ChunkStreamer.ts`.
- **Dua puluh jenis kendaraan yang porsinya berbeda menurut tingkat jalan** (K14). Membaca kelas jalan OSM di graph.json wilayah baru. Bus dan truk hanya di jalan tertiary ke atas, becak dan sepeda di jalan kecil. Lokasi: `MIX dan minRank di src/game/traffic/fleet.ts`.
- **Kendaraan parkir berganti jenis sekelas yang sama besarnya** (K14). Bekerja pada daftar parkir enam jenis yang dihasilkan pipeline peta. Lokasi: `parkedKind di src/game/traffic/fleet.ts`.
- **Pelat L, debu, warna cat, dan muatan menurut golongan kendaraan** (K14). Dari benih tiap kendaraan. Kode wilayah pelat tertulis di FleetView.ts; ubah bila kota lain ditambah. Lokasi: `src/game/view/paints.ts, FleetView.ts`.
- **Urusan warga menurut jam dan tempat: kerja, sekolah, pasar, makan siang, masjid, nongkrong, jalan-jalan, lari pagi, dan menyapu** (K15). Tujuan dibaca dari daftar tempat di graph.json. Jam dan jenis tempat baru cukup ditambah di tabel HABITS. Lokasi: `src/game/people/routine.ts`.
- **Rute warga dan penyeberangan di zebra cross atau di mulut jalan kecil** (K15). Zebra cross dibaca dari graph.json; mulut jalan sampai 9 m lebar ikut dipakai. Lokasi: `src/game/people/journey.ts, crossing.ts`.
- **Juru parkir, satpam, dan pangkalan ojek** (K15). Dibaca dari jajaran motor parkir serta letak hotel, kantor, dan pasar. Kata kunci tempat ramai ada di CUSTOM. Lokasi: `src/game/people/workplaces.ts`.
- **Penjual melayani, antrean di gerobak, dan orang makan di tenda** (K15). Peran dibaca dari letak orang terhadap gerobak. Bila ukuran gerobak di furniture.ts berubah, sesuaikan LINE dan roleAt. Lokasi: `src/game/people/stalls.ts, workers.ts, roleAt di workplaces.ts`.
- **Warga berpayung atau berteduh di emperan saat hujan** (K15). Tembok dicari dari collider gedung di sekitar trotoar. Lokasi: `src/game/people/shelter.ts`.
- **Warga memutari pohon, gerobak, tempat sampah, dan kendaraan parkir, turun ke tepi aspal bila trotoarnya tertutup, dan menyelinap di samping pemain yang berdiri di jalurnya** (K15). Membaca collider kota dan daftar kendaraan parkir. Perabot jenis baru ikut dihindari bila punya tiang tabrakan di furniture.ts. Lokasi: `src/game/people/strolling.ts, street.ts`.
- **Bangku, halte, dan kursi plastik yang bisa diduduki, serta lapak yang bisa dibeli jajanannya** (K16). Dibaca dari perabot jalan tiap potongan peta. Perabot jenis baru perlu satu cabang di readSpots. Lokasi: `src/game/people/acts/spots.ts`.
- **Bersandar di tembok, melangkahi pagar rendah, dan naik tangga** (K16). Memakai tembok fisika yang sudah ada. Lokasi: `src/game/people/acts/Lean.ts, vault.ts, Walker.ts`.
- **Naik dan turun kerb dari arah, jarak, dan laju mana pun** (K16). Memakai permukaan trotoar yang sudah ada. Berlaku untuk undakan 0,5 sampai 33 cm; yang lebih tinggi tetap menahan. Lokasi: `src/game/people/Walker.ts`.
- **Mencegat angkot di tepi jalan atau menunggunya di halte** (K16). Bekerja di semua jalan yang dilalui angkot. Trayek asli belum dipakai. Lokasi: `src/game/people/acts/Ride.ts, src/game/traffic/Traffic.ts`.
- **Marka, zebra cross, kerb, rambu, tiang, lampu, halte, dan bangku memakai satu tabel ukuran bersumber** (K17). Dibaca game dan pipeline peta; tes menolak ukuran yang berubah diam-diam. Lokasi: `src/game/world/streetSizes.json`.
- **Lorong parkir yang berjajar menjadi satu lahan bergaris petak, bukan hamparan kerb** (K17). Sela antarlorong service sampai 5,6 m disatukan. Lokasi: `parking_lots di tools/map/sbymap/surfaces.py`.
- **Median dan pulau jalan ditanami semak dan pohon** (K17). Ujung dekat zebra cross dibiarkan terbuka. Lokasi: `_plant_medians di tools/map/sbymap/parks.py`.
- **Tanah kosong di depan gedung di jalan utama menjadi semen atau rumput** (K17). Lahan tanpa bangunan tetap dibiarkan kosong. Lokasi: `tidy_frontage di tools/map/sbymap/parks.py`.
- **Tutup bak kontrol, tambalan galian, bolard di zebra cross, dan papan nama jalan kecil** (K17). Diletakkan aturan dengan acakan tetap; bukan survei. Lokasi: `tools/map/sbymap/props.py dan markings.py`.
- **Asap knalpot, debu, daun gugur, merpati, dan genangan setelah hujan** (K17). Mengikuti pohon, kendaraan, dan cuaca di sekitar pemain. Lokasi: `src/game/view/Ambience.ts dan materials.ts`.
- **Potongan kota di sekitar titik awal diunduh sejak halaman awal** (Muat cepat). Dipilih dari spawn dan chunks di manifest.json. Bila titik awal bisa dipilih pemain, fetchFirst harus menerima titik yang dipilih. Lokasi: `src/game/core/firstFiles.ts`.

## Perlu data wilayah (17)

- [ ] **Tinggi gedung dari sumber, bukan taksiran** (K8). Isi tinggi dari sumber data, lalu periksa menara satu per satu. Lokasi: `tools/map/sbymap/buildings.py`.
  - 361 dari 11.216 gedung masih taksiran
- [ ] **Lebar trotoar jalan utama yang berbeda dari ukuran bawaan** (K8). Tulis lebarnya beserta sumbernya, atau tandai taksiran. Pejalan kaki membacanya dari peta. Lokasi: `streets di tools/map/config.json`.
- [ ] **Lampu hias dan pohon khas satu jalan** (K8). Isi `lamps` dan `lively` pada jalannya. Lokasi: `streets di tools/map/config.json`.
- [ ] **Lebar sungai tanpa poligon dan tinggi muka air** (K0). Lebar bawaan 26 m hanya taksiran untuk Kali Mas. Lokasi: `river di tools/map/config.json`.
- [ ] **Kode kelurahan untuk prakiraan BMKG** (K0). Sekarang hanya Kelurahan Genteng. Tambahkan kode per wilayah. Lokasi: `src/lib/weather.ts`.
- [ ] **Tinggi gedung dari Google Open Buildings 2.5D, disilangkan dengan tag tinggi dan lantai OSM** (K12). Jalankan fetch_heights.py tanpa --unduh untuk melihat ukuran, minta izin pemilik, lalu unduh. Data satelit jenuh di sekitar 95 m, jadi menara yang lebih tinggi harus punya tag height atau building:part di OSM. Lokasi: `tools/map/fetch_heights.py, tools/map/sbymap/heights.py, heightSource di tools/map/config.json`.
  - 361 dari 11.216 gedung masih taksiran
- [ ] **Watak kampung: tua, padat, atau perumahan** (K13). Bawaannya ditaksir: denah rata-rata di atas 135 m2 berarti perumahan, dalam 350 m dari sungai besar berarti kampung tua, sisanya padat. Jarak dari sungai hanya cocok untuk Kali Mas; periksa ulang dan tulis pengecualiannya per nama jalan. Lokasi: `alleys.characters di tools/map/config.json, find_lanes di alleys.py`.
- [ ] **Pemakaman** (K13). Diambil dari tag landuse=cemetery. Bila tidak ada, ditaksir dari tanah kosong di tepi jalan bernama Makam. Tulis nama jalannya di config bila makamnya bergaya Belanda. Lokasi: `_graveyards di alleys.py, alleys.colonialCemeteries di tools/map/config.json`.
- [ ] **Kode trayek angkot, jurusannya, dan warna badannya** (K14). Sekarang lyn D, M, O, dan P di sekitar pusat kota. Tambahkan lyn yang benar-benar lewat di wilayah baru beserta sumbernya; warna sekarang masih taksiran. Lokasi: `LYN di src/game/view/paints.ts, ARTS di src/game/view/liveries.ts`.
- [ ] **Jurusan di papan depan bus kota** (K14). Sekarang Purabaya-Perak dan Benowo-Tunjungan. Sesuaikan dengan rute yang melewati wilayah baru. Lokasi: `ARTS di src/game/view/liveries.ts, artOf di paints.ts`.
- [ ] **Becak dan sepeda di kawasan yang memang ramai becak** (K14). Porsinya sekarang hanya menurut tingkat jalan. Untuk Kota Lama, pasar, dan stasiun, tambahkan porsi per kawasan dengan sumber. Lokasi: `MIX di src/game/traffic/fleet.ts`.
- [ ] **Masjid dan musala dikenali dari namanya untuk waktu salat** (K15). Tempat ibadah tanpa kata masjid atau musala di OSM tidak didatangi. Lengkapi namanya, dan sesuaikan PRAYERS bila wilayahnya jauh dari Surabaya. Lokasi: `mosque dan PRAYERS di src/game/people/routine.ts`.
- [ ] **Warna seragam pekerja dan pelajar** (K15). Seragam petugas kebersihan dan parkir berbeda di tiap kota. Model warga baru perlu satu baris di CLOTH. Lokasi: `src/game/people/outfits.ts`.
- [ ] **Jajanan dan harga yang cocok dengan papan nama gerobak dan kain tenda** (K16). Papan nama makanan yang baru perlu satu baris di MENU; tes acts.test.ts gagal bila lupa. Lokasi: `src/game/people/acts/snacks.ts`.
- [ ] **Lapangan basket dari data peta** (K16). Jalankan ulang tools/map/courts.py untuk wilayah baru, lalu periksa arah dan ukurannya. Lokasi: `tools/map/courts.py, src/game/people/acts/courts.json`.
- [ ] **Taman dengan jalan setapak, pohon, bangku, lampu, dan papan nama** (K17). Batas dan jalur OSM ikut otomatis. Isi `skip` untuk taman yang dibuat sendiri dan `plazas` untuk lapangan di tengah taman, lalu periksa dari foto. Lokasi: `tools/map/sbymap/parks.py dan parks di tools/map/config.json`.
- [ ] **Pos polisi** (K17). Hanya yang tercatat di OSM sebagai amenity=police di bawah 70 m2. Tambahkan yang belum tercatat bila ada sumbernya. Lokasi: `police_posts di tools/map/sbymap/parks.py`.

## Dibuat satu per satu (7)

- [ ] **Bangunan yang dikenali orang dibuat dari foto rujukan berlisensi terbuka** (K1). Pilih bangunan yang menghadap jalan utama, kumpulkan foto, lalu modelkan di atas denah OSM. Lokasi: `tools/models/facades.py, landmarks.py, dan facades di tools/map/config.json`.
  - Belum dibuat khusus (39): Amaris Hotel, Aria Centra Hotel, Bisanta Bidakara Hotel, Cleo Business Hotel Walikota Mustajab, Cleo Hotel, DoubleTree by Hilton Surabaya, Grand Dafam Hotel, Grand Surabaya Hotel, Hotel 88, Hotel Bekizaar, Hotel Cendana, Hotel Ibis Basuki Rahmat, Hotel Platinum Surabaya, Hotel Tanjung Surabaya, Hotel Wyndham Surabaya, Kampi Hotel, Kantor Kecamatan Bubutan, Kantor Pemerintahan Kota Surabaya, Leedon Hotel & Suites Surabaya, MEX, Midtown Hotel, Museum Pendidikan, Nite And Day Hotel Kedungdoro, Pasar Blauran Baru, Pasar Kaliasin, Pasar Kedungsari, Pasar Tunjungan, Perpustakaan Umum, Royal Regal Hotel, Rumah Kelahiran Bung Karno, Sheraton, Surabaya Plaza, Surabaya Suites Hotel, Swiss-Belinn, The Empire Palace, Tunjungan Electronic Centre, Tunjungan Hotel, World Trade Center, Yello
- [ ] **Keterangan sejarah dan kalimat warga tentang tempat di sekitarnya** (C3). Tulis dengan sumber sejarah yang disebutkan. Lokasi: `src/game/people/dialog.ts`.
- [ ] **Rute Kejar Waktu** (K0). Satu rute legal per wilayah, lalu jalankan map:validate. Lokasi: `routes di tools/map/config.json`.
- [ ] **Tempat khas di luar Jalan Tunjungan beserta menara di atas gedungnya** (K12). Tambahkan id OSM, tinggi, dan sudut hadapnya, bangun peta, lalu modelkan di atas denahnya dan kemas dengan tools/models/squeeze-glb.mjs. Menara mengikuti building:part dari OSM; tulis "masses": true bila bagiannya belum digambar di sana, supaya menara dan kakinya dibaca dari satelit. Lokasi: `icons di tools/map/config.json, tools/models/icons.py dan icons_more.py, public/models/khas.glb`.
- [ ] **Halaman tempat khas: rumput, plaza, pagar, gerbang, dan palem** (K12). Tulis ukurannya dalam arah hadap gedung. Bentuk akhirnya dipotong otomatis oleh jalan dan trotoar. Lokasi: `icons.*.grounds di tools/map/config.json, tools/map/sbymap/grounds.py`.
- [ ] **Lihat enam gang dari tinggi mata di tiap wilayah baru** (K13). Pilih gang tua, padat, dan perumahan. Periksa rumah yang menutup halaman sekolah, masjid, atau lapangan yang sebenarnya terbuka. Lokasi: `pemain di /play`.
- [ ] **Tempat khas di luar Tunjungan menyusul sesudah permainan mulai** (Muat cepat). Semua tempat khas masih satu berkas. Pecah menurut wilayah bila khas.glb melewati 1 MB saat dikirim, dan masukkan ke FIRST_MODELS bila letaknya terlihat jelas dari titik awal. Lokasi: `loadIcons di src/game/view/GameWorld.tsx, Landmarks.add`.
