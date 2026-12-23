# Putar Kota | Surabaya Driving Simulator

## Instruksi utama untuk Claude Code dan Codex

Kamu bertanggung jawab mengimplementasikan game menyetir 3D berbasis web di repositori ini. Kerjakan langsung di file proyek, jalankan aplikasinya, uji hasilnya, dan perbaiki masalah yang kamu temukan. Berikan update dan laporan dalam bahasa Indonesia. Gunakan bahasa Inggris untuk nama tipe, fungsi, variabel, dan modul.

Jika saya hanya meminta kamu membaca lalu menjalankan prompt ini, kerjakan **MVP Surabaya Pusat** sampai dapat dimainkan sesuai kriteria di bawah. Jika sesi sebelumnya sudah menghasilkan kode, lanjutkan dari kondisi aktual repo dan catatan terakhir. Jangan memulai ulang proyek yang masih bisa digunakan. Jika MVP sudah lulus, kerjakan prioritas lanjutan pertama yang belum selesai atau ikuti arahan terbaru saya.

## 1. Pengalaman yang ingin saya buat

Nama kerja game ini **Putar Kota**. Pemain membuka tautan, menekan **Mulai Berkendara**, lalu langsung berada di belakang kemudi mobil di Jalan Tunjungan, Surabaya. Ia bisa menyusuri kota, mengenali persimpangan dari ingatan, mencari jalan tanpa GPS, atau mencoba mengalahkan waktu pribadinya.

Ambil inspirasi dari kebebasan menjelajah dan respons berkendara game open-world seperti GTA V dan VI. Buat identitas, kode, mobil, tampilan, audio, dan aset orisinal atau berlisensi sesuai penggunaan. Fokus permainan ada pada kendaraan. Di luar cakupan proyek ini ada pertarungan, senjata, karakter yang berjalan kaki, dan misi kriminal.

### Urutan prioritas

1. Mobil terasa enak dikendarai dengan keyboard, termasuk pada kecepatan rendah.
2. Jalan mengikuti Surabaya yang nyata. Orang yang hafal Tunjungan semestinya bisa mengenali rute tanpa minimap.
3. Game dapat dimuat dari tautan Vercel dan tetap responsif di laptop dengan spesifikasi menengah.

Target akhir mencakup seluruh Kota Surabaya dalam skala 1:1. Bangun satu bagian kota yang matang dahulu. Pisahkan cakupan yang bisa dimainkan, wilayah yang baru diimpor, dan wilayah yang sudah diverifikasi.

## 2. Langkah pertama saat mulai atau melanjutkan

1. Baca instruksi repo yang tersedia, termasuk AGENTS.md, CLAUDE.md, README, dan docs/HANDOFF.md bila ada. Periksa struktur direktori, status Git, perubahan lokal, lockfile, versi runtime, skrip, serta aset yang sudah tersedia. Jangan menampilkan isi rahasia.
2. Sampaikan secara ringkas kondisi awal, pekerjaan yang akan dilakukan, dan cara mengujinya. Lanjutkan implementasi setelah rencana singkat. Ambil keputusan teknis rutin secara mandiri dan catat asumsi penting.
3. Untuk repo kosong, inisialisasi Next.js App Router dengan TypeScript strict, ESLint, dan npm. Pertahankan file prompt ini. Jika generator menolak direktori berisi dokumen, gunakan direktori sementara lalu gabungkan file secara aman. Untuk repo yang sudah ada, ikuti package manager dan struktur yang berlaku.
4. Pertahankan pekerjaan pengguna. Jangan melakukan reset paksa, menghapus kode yang tidak terkait, mengganti lockfile tanpa alasan, atau menimpa konfigurasi rahasia. Jangan melakukan push, publikasi, deployment publik, atau membeli layanan tanpa instruksi saya. Siapkan build yang dapat di-deploy.
5. Jika akses data atau layanan tertentu terhambat, tetap kerjakan bagian independen. Catat titik hambatan, apa yang sudah dicoba, dan langkah pemulihan yang spesifik. Jangan mengklaim fitur selesai hanya karena tampilannya tersedia.

## 3. Stack yang dipilih

| Lapisan | Pilihan | Tanggung jawab |
| --- | --- | --- |
| Framework web | Next.js App Router, React, TypeScript | Halaman awal, layar permainan, pengaturan, dan API bila dibutuhkan |
| Rendering | Three.js, @react-three/fiber, @react-three/drei | Dunia 3D, kamera, cahaya, model GLB, dan loading |
| Fisika | Rapier 3D melalui @react-three/rapier | Sasis, roda, suspensi, gaya mesin, pengereman, dan benturan |
| UI dan state | Tailwind CSS dan Zustand | HUD, mode permainan, preferensi, dan status sesi |
| Audio | Web Audio API atau Howler.js | Mesin mengikuti RPM, ban selip, benturan, dan volume |
| Data geografis | OpenStreetMap, Osmium, Python, GeoPandas, Shapely, pyproj | Ekstraksi, pembersihan, proyeksi, dan validasi geometri |
| Aset | Blender bila diperlukan, glTF/GLB | Mobil, bangunan khas, dan penyederhanaan geometri |
| Pengujian | Vitest, pytest, Playwright atau perangkat setara di repo | Logika game, pipeline geospasial, dan pengujian browser |
| Hosting | Vercel | Aplikasi web dan aset MVP berukuran kecil |

Pilih versi stabil yang kompatibel, cek peer dependencies React, Fiber, dan Rapier, lalu simpan lockfile. Jangan menggunakan penyelesaian konflik paksa sebagai pilihan pertama. Pastikan Rapier memakai satu world fisika yang sama dengan kendaraan dan collider peta.

Muat komponen 3D hanya di browser. Bila perlu gunakan next/dynamic dengan ssr dinonaktifkan dari Client Component. Pisahkan loop fisika dan rendering dari pembaruan UI React. Gunakan ref atau objek simulasi untuk transformasi per frame. Perbarui angka HUD dengan frekuensi terbatas.

MVP harus bisa dijalankan tanpa akun, database, API berbayar, atau kredensial cloud. Simpan pengaturan, rekor, dan replay terbaik secara lokal. Pilih IndexedDB untuk rekaman yang cukup besar. Siapkan abstraksi penyimpanan agar sinkronisasi daring dapat ditambahkan kemudian.

## 4. Cakupan pertama yang wajib selesai

- Satu mobil hatchback orisinal yang bisa dikendalikan dengan kamera orang ketiga.
- Koridor Jalan Tunjungan di sekitar Gedung Siola dan Hotel Majapahit, termasuk jalan penghubung yang diperlukan untuk berkendara dan mengulang rute secara legal. Ambil batas area dari data aktual, jangan memaksa kotak 1 km bila memotong simpang penting.
- Mode **Jelajah Bebas** dan **Kejar Waktu**, tombol mulai ulang, jeda, pengaturan kualitas, pengaturan suara, dan pemulihan saat mobil terbalik atau keluar area.
- Minimap, penanda arah mobil, nama jalan, speedometer km/jam, dan indikator gigi. Timer dan checkpoint hanya muncul saat tantangan aktif.
- Satu tantangan yang bisa diulang pada rute Surabaya asli, dengan waktu terbaik lokal. Sediakan rekaman bayangan mobil pribadi jika seluruh fungsi dasar dan peta sudah stabil.
- Tampilan desktop sebagai prioritas. Sediakan kontrol sentuh dasar untuk layar lanskap dan tata letak yang tidak menutup jalan. Catat jika perangkat fisik belum diuji.

Untuk MVP, gunakan pencahayaan sore hari yang tetap. Tunda simulasi keramaian dan lalu lintas padat sampai kemudi, peta, dan performa sudah terbukti.

## 5. Peta asli Surabaya dan standar presisi

### Sumber dan riwayat data

- Dahulukan ekstrak OSM lokal yang sudah ada dan memiliki asal jelas. Jika belum ada, gunakan ekstrak Jawa dari Geofabrik lalu potong wilayah Surabaya dengan Osmium sebelum memproses detailnya. Untuk prototipe kecil, kueri OSM terbatas di area Tunjungan dapat dipakai satu kali saat persiapan data. Simpan hasilnya dan hormati kebijakan layanan. Game tidak bergantung pada kueri peta publik setiap frame atau setiap pengguna membuka halaman.
- Simpan sumber, tanggal snapshot, batas wilayah, versi data, lisensi, dan langkah reproduksi dalam manifest. Pisahkan data mentah, perubahan manual, dan keluaran yang siap dimainkan.
- Gunakan data resmi Pemkot Surabaya, data elevasi DEMNAS dari BIG, hasil survei, atau referensi lain hanya jika tersedia dan izin penggunaannya sesuai. Jangan menyalin aset atau menjiplak peta dari sumber yang melarangnya.
- Cantumkan “© OpenStreetMap contributors” dengan tautan ke halaman hak cipta OSM di menu kredit atau lokasi yang mudah ditemukan. Dokumentasikan kewajiban ODbL yang berlaku untuk distribusi data turunan. Catat sumber serta lisensi semua model, tekstur, font, dan audio.
- Bila data nyata belum tersedia, gunakan lintasan sintetis kecil hanya untuk pengembangan fisika dan pengujian dengan label **Lintasan uji**. Jangan menyamarkannya sebagai Surabaya. Status MVP peta tetap belum selesai.

### Koordinat dan skala

1. Baca koordinat WGS 84 dengan urutan longitude, latitude. Proyeksikan ke WGS 84 / UTM zone 49S, EPSG:32749, dengan satuan meter. Gunakan always_xy=True pada pyproj.
2. Tetapkan origin lokal yang stabil dan tersimpan di manifest. Di Three.js gunakan X = easting - originE, Y = elevasi relatif, Z = -(northing - originN). Dengan demikian arah utara sejajar dengan -Z. Gunakan satu unit dunia untuk satu meter.
3. Terapkan transformasi yang sama pada mesh jalan, collider, bangunan, waypoint, posisi mobil, replay, dan minimap. Simpan fungsi invers agar posisi di game bisa diperiksa kembali pada peta.
4. Hitung kecepatan dari meter per detik dikali 3,6. Jangan memendekkan ruas jalan atau mengubah ukuran kota agar perjalanan terasa lebih cepat.

### Pembentukan jalan dan lingkungan

- Bangun graf jalan yang dapat dilalui mobil. Pertahankan ID sumber, nama, arah satu jalur termasuk oneway=-1, hak akses, bundaran, larangan belok, jumlah lajur, median, ruas terpisah, dan titik putar balik bila datanya tersedia. Terapkan lalu lintas kiri.
- Bentuk permukaan jalan dengan lebar yang terukur bila tersedia. Jika hanya jumlah lajur atau kelas jalan yang diketahui, gunakan aturan estimasi yang terdokumentasi. Bedakan nilai hasil pengukuran, nilai sumber, dan estimasi.
- Satukan permukaan simpang secara geometris. Hindari celah, permukaan bertumpuk, dan benturan palsu di sambungan ruas. Jangan menghubungkan dua jalur yang hanya berpotongan pada gambar dua dimensi tetapi berbeda ketinggian. Hormati bridge, tunnel, layer, dan konektivitas node.
- Gunakan elevasi medan sebagai dasar. Bentuk profil jembatan dan underpass secara terpisah. Jika datanya belum cukup, tandai untuk koreksi manual. Jangan menurunkan tinggi flyover langsung dari permukaan tanah.
- Bentuk gedung dari footprint. Gunakan height atau building:levels jika tersedia. Jika perlu perkiraan, catat asumsinya. Prioritaskan siluet, posisi, proporsi, dan ciri fasad Siola serta Hotel Majapahit. Hindari gedung yang memotong jalan.
- Tambahkan marka, trotoar, pohon peneduh, tiang lampu, papan nama jalan, dan detail ruko secara hemat. Letakkan objek dengan aturan yang mencegah objek dekoratif menghalangi jalur mobil.
- Buat collider sederhana terpisah dari mesh visual. Tampilkan batas area yang belum tersedia dengan jelas dan sediakan pengembalian ke titik aman. Jangan biarkan mobil jatuh ke ruang kosong.

### Pengujian presisi

Pisahkan pengujian komputasi dari pengukuran terhadap kondisi lapangan.

| Pemeriksaan | Kriteria penerimaan |
| --- | --- |
| Konversi koordinat | Galat numerik pergi-pulang pada sampel kurang dari 0,1 m |
| Skala | Ruas uji terproyeksi 100 m memiliki panjang 100 unit, sebelum penyederhanaan |
| Geometri | Bandingkan panjang rute dan posisi simpang hasil impor terhadap data sumber, lalu laporkan selisih |
| Konektivitas | Rute uji dapat dilalui, arah dan larangan belok dipatuhi, jembatan tidak tersambung ke jalan di bawahnya |
| Posisi absolut | Sasaran P95 galat horizontal maksimal 2 m pada titik cek jalan utama yang punya referensi independen memadai |

Untuk posisi absolut, gunakan titik fisik yang sama pada kedua dataset, minimal 20 titik yang tersebar di koridor bila tersedia. Laporkan jumlah titik, sumber pembanding, ketelitian referensi, median, P95, maksimum, dan titik gagal. Koordinat hasil ekspor OSM sendiri tidak dapat dipakai sebagai pembanding independen. Jika bukti belum memadai, tulis **akurasi absolut belum terverifikasi**. Jangan menyatakan seluruh kota presisi dua meter.

## 6. Kendaraan, kontrol, dan kamera

Model berkendara bergaya arcade dengan bobot mobil yang terasa wajar. Mulai dari sasis rigid body dinamis dan empat roda raycast. Gunakan pengontrol kendaraan Rapier bila sesuai dengan versi terpasang. Atur titik berat, panjang suspensi, pegas, redaman, distribusi traksi, sudut kemudi, hambatan udara, dan daya rem di satu konfigurasi yang mudah disetel.

- Simulasi dengan langkah tetap 1/60 detik. Urutkan input, pembaruan kendaraan, langkah fisika, lalu interpolasi visual. Hindari melangkahkan world dua kali.
- Setir berangsur kembali ke tengah. Kurangi sudut maksimum pada kecepatan tinggi. Mobil harus bisa parkir, berputar, mengerem, mundur, dan keluar dari drift secara terkendali.
- S mengerem saat maju. Masukkan gigi mundur setelah hampir berhenti dengan jeda yang wajar. Rem tangan terutama memengaruhi roda belakang.
- Putaran dan belokan roda visual mengikuti gerak aktual. Kamera mengikuti secara halus, melihat sedikit ke depan, tidak menembus tembok, dan tidak membuat pemain pusing.
- Simpan posisi aman terakhir di atas jalan. Reset mengembalikan posisi dan orientasi serta membersihkan kecepatan linear, angular, dan input tersangkut.

| Kontrol | Aksi |
| --- | --- |
| W / panah atas | Gas |
| S / panah bawah | Rem dan mundur |
| A, D / panah kiri, kanan | Kemudi |
| Spasi | Rem tangan |
| C | Ganti jarak kamera |
| R | Kembalikan mobil ke jalan |
| M | Buka atau tutup peta |
| Esc | Jeda atau lanjutkan |

Dukung beberapa tombol sentuh sekaligus. Lepaskan input saat tab kehilangan fokus. Tangani pause/resume tanpa lonjakan simulasi. Aktifkan audio setelah interaksi pertama dan sediakan mute.

## 7. Pengalaman pemain dan tantangan

Halaman awal sederhana dengan judul Putar Kota, lokasi Surabaya, aksi utama Mulai Berkendara, pilihan mode, dan pengaturan. Tampilkan kemajuan loading yang benar, pesan kegagalan yang dapat dipahami, serta tombol coba lagi. Saat berkendara, pertahankan bidang pandang luas. Tempatkan minimap di kiri bawah dan kecepatan di kanan bawah. Gunakan bahasa Indonesia yang alami.

Gunakan jalur aktual di sekitar Tunjungan untuk tantangan **Hafal Surabaya?**. Tentukan titik awal, urutan checkpoint, arah masuk, dan titik akhir dari graf yang sudah diperiksa. Jangan mengasumsikan arah berkendara hanya dari urutan nama landmark.

1. Pemain memilih Kejar Waktu dan boleh mematikan panduan GPS.
2. Setelah hitung mundur, mulai timer simulasi. Checkpoint harus dilewati berurutan dengan arah yang benar. Deteksi lintasan antarposisi agar mobil cepat tidak melewatkan gerbang.
3. Jeda menghentikan simulasi dan timer. Reset saat tantangan mengulang percobaan. Jangan izinkan teleport menghasilkan rekor.
4. Tampilkan waktu finis, selisih terhadap rekor terbaik, dan tombol coba lagi. Simpan berdasarkan ID rute, versi peta, dan konfigurasi kendaraan.
5. Untuk ghost lokal, rekam waktu simulasi, posisi, dan rotasi secara berkala. Putar ulang dengan interpolasi sebagai mobil transparan tanpa collider. Jangan memutar replay pada peta yang tidak kompatibel.

## 8. Performa dan Vercel

- Bangun peta sebelum deployment melalui skrip yang dapat diulang. Jangan menjalankan pengolahan data Jawa, Python GIS, atau Blender pada setiap request maupun setiap build web di Vercel.
- Mulai dengan chunk 256 × 256 m yang dapat dikonfigurasi. Potong geometri di batas chunk secara konsisten, jaga sambungan jalan, dan gunakan ID stabil. Muat area dekat pemain dahulu, lalu area di depan berdasarkan arah dan kecepatan. Pertahankan collider sampai aman dilepas.
- Gunakan instancing untuk objek berulang, detail bertingkat, pemangkasan objek di luar kamera, dan kompresi aset sesuai hasil profiling. Lepaskan resource GPU yang tidak terpakai dan hindari pemuatan ganda. Sediakan kualitas rendah, sedang, tinggi.
- Untuk MVP simpan keluaran kecil di public/maps dengan manifest versi. Siapkan URL dasar opsional untuk CDN atau Cloudflare R2 ketika aset membesar. Siapkan CORS dan cache versi bila penyimpanan eksternal dipakai. Jangan kirim dataset mentah ke browser.
- Sasaran awal adalah unduhan sampai bisa menyetir maksimal 15 MB terkompresi, 60 FPS pada desktop uji dan 30 FPS pada ponsel uji. Ukur ukuran transfer saat cache kosong dan performa rute minimal 60 detik. Laporkan perangkat, resolusi, browser, pengaturan, FPS median, dan waktu frame P95. Bila pengujian hanya tersedia di browser headless, nyatakan keterbatasannya.
- Jika WebGL 2 tidak tersedia, tampilkan pesan yang membantu. Jika aset gagal dimuat, sediakan pemulihan atau percobaan ulang. Pastikan reload langsung pada URL permainan berhasil.

## 9. Organisasi proyek dan perintah

Sesuaikan dengan konvensi repo. Untuk proyek baru, gunakan pembagian berikut.

| Lokasi | Isi |
| --- | --- |
| src/app | Halaman awal dan /play |
| src/game/vehicle | Fisika, konfigurasi kendaraan, kontrol, dan kamera |
| src/game/world | Streaming chunk, jalan, bangunan, collider, dan pencahayaan |
| src/game/geo | Transformasi koordinat, graf jalan, dan manifest |
| src/game/modes | Jelajah, timer, checkpoint, dan ghost |
| src/components dan src/stores | Menu, HUD, pengaturan, dan status sesi |
| tools/map | Skrip impor, validasi, dan ekspor peta beserta versi dependensi |
| public/maps dan public/models | Hasil siap pakai berukuran kecil |
| tests dan docs | Pengujian, lisensi, catatan verifikasi, dan handoff |

Sediakan perintah yang sesuai dengan package manager untuk dev, lint, typecheck, test, build, serta validasi dan pembuatan map. Dokumentasikan perintah sebenarnya di README, termasuk contoh Windows PowerShell, versi Node/Python yang didukung, lokasi data input, dan cara menjalankan build produksi lokal. Pisahkan pemasangan dependensi GIS dari instalasi web. Pengguna yang sudah memiliki aset siap pakai harus bisa menjalankan game tanpa memasang seluruh tool GIS.

## 10. Urutan kerja dan kapan boleh menyatakan selesai

Kerjakan berurutan dalam satu sesi sejauh memungkinkan. Jangan berhenti hanya untuk menunggu persetujuan di antara tahap rutin.

1. **Fondasi.** Jalankan aplikasi, tampilkan scene 3D, siapkan fisika dan mobil yang bisa dikendalikan. Uji rem, mundur, belok, tabrakan, reset, dan kamera.
2. **Koridor Surabaya.** Impor data, hasilkan jalan dan bangunan, pasang collider dan landmark, periksa transformasi serta arah jalan. Berkendara melintasi sekurangnya satu batas chunk.
3. **Permainan.** Selesaikan menu, HUD, minimap, audio, kontrol sentuh, Jelajah Bebas, Kejar Waktu, hasil, dan penyimpanan lokal.
4. **Verifikasi.** Jalankan lint, typecheck, pengujian unit, pengujian pipeline, build produksi, dan smoke test browser. Perbaiki error yang dapat direproduksi. Uji ulang fungsi terdampak.
5. **Serah terima.** Lengkapi README, docs/MAP-DATA.md, docs/VALIDATION.md, dokumen kredit atau lisensi, dan docs/HANDOFF.md. Catat setiap tes yang belum bisa dijalankan.

### Kriteria kesiapan untuk uji pengguna

- Instalasi dari lockfile dan build produksi berhasil dengan instruksi terdokumentasi.
- Mulai Berkendara benar-benar membuka scene yang interaktif. Input menggerakkan mobil, kamera mengikuti, dan kecepatan berubah sesuai simulasi.
- Rute Tunjungan yang diimpor dapat diselesaikan dari awal hingga akhir. Pemain dapat berhenti, mundur, dan berpindah chunk tanpa jatuh atau tersangkut pada sambungan jalan.
- GPS, minimap, objek, dan collider berada pada lokasi yang konsisten. Tidak ada titik awal di dalam bangunan.
- Kejar Waktu menolak urutan salah, menyimpan rekor yang sah, serta mempertahankannya sesudah halaman dimuat ulang.
- Laporan membedakan hasil pengukuran nyata, estimasi, target performa, dan akurasi yang belum terverifikasi. Jangan mengganti kegagalan tes dengan penghapusan tes.

## 11. Pengembangan lanjutan setelah MVP

Urutkan pekerjaan lanjutan berdasarkan fondasi yang sudah lulus pengujian. Gunakan kembali kode inti.

1. **Tantang Teman.** Tambahkan tautan berbagi ghost, Next.js Route Handlers, PostgreSQL dan Prisma untuk metadata. Simpan rekaman yang besar di object storage. Batasi ukuran, validasi versi rute dan kewajaran waktu, serta hindari mempercayai skor klien untuk peringkat resmi. Pemain dapat membalas tantangan pada waktu berbeda.
2. **Perluasan kota.** Lanjutkan Surabaya Pusat, jalan utama lintas wilayah, lalu lingkungan lain sampai batas administratif Kota Surabaya. Prioritaskan Basuki Rahmat, Darmo, Ahmad Yani, MERR, Kenjeran, Tanjung Perak, dan Surabaya Barat sesuai konektivitas data. Gunakan PostGIS bila kueri spasial server sudah diperlukan. Pisahkan perluasan ke luar kota sebagai fase tersendiri.
3. **Kota hidup.** Tambahkan kendaraan NPC yang mengikuti graf jalan, lampu lalu lintas, siang-malam, cuaca, dan mode Night Drive. Uji performa tiap penambahan.
4. **Garasi dan misi.** Tambahkan beberapa mobil orisinal, kamera kabin, transmisi manual, modifikasi, tantangan parkir, drift, pengantaran, dan taksi. Gunakan akun opsional jika pemain ingin menyinkronkan progres.
5. **Konvoi langsung.** Uji room privat 4–8 pemain dengan undangan. Evaluasi Socket.IO atau WebSocket, sinkronisasi waktu, interpolasi, rekoneksi, validasi server, dan pemulihan state. Pertahankan aplikasi di Vercel. Untuk simulasi otoritatif yang perlu terus berjalan, evaluasi server Node.js terpisah berdasarkan hasil uji latensi, durasi koneksi, dan biaya.

## 12. Aturan serah terima Claude Code dan Codex

Setiap selesai satu tahap penting atau sebelum mengakhiri sesi, perbarui docs/HANDOFF.md. Gunakan satu catatan yang sama untuk kedua alat. Jangan mengandalkan riwayat percakapan.

- Tanggal dan tahap aktif, status Git bila tersedia, serta perubahan lokal yang harus dipertahankan.
- Fitur yang benar-benar bekerja dan file utama yang diubah.
- Cara menjalankan, perintah uji yang dipakai, hasil lulus atau gagal, dan kendala yang belum terselesaikan.
- Snapshot data, origin peta, area terimpor, area dapat dimainkan, hasil validasi, dan detail yang masih berupa perkiraan.
- Keputusan teknis beserta alasannya, risiko, dan tiga langkah berikutnya berdasarkan prioritas. Tulis langkah pertama secara konkret agar alat berikutnya bisa langsung bekerja.

Saat menerima handoff, cocokkan catatan dengan repo aktual. Jika ada selisih, periksa langsung dan koreksi catatan. Jangan menimpa pekerjaan yang belum di-commit milik pengguna atau alat lain.

Dalam jawaban akhir laporkan secara singkat hasil yang bisa dimainkan, perintah untuk mencoba, status tes dan build, cakupan Surabaya yang tersedia, keterbatasan, dan lokasi handoff. Sertakan URL hanya bila benar-benar tersedia. Jangan menyatakan game sudah online jika baru selesai di lokal.

## Rujukan teknis awal

- [Ekstrak OpenStreetMap untuk Jawa](https://download.geofabrik.de/asia/indonesia/java/)
- [Lisensi OpenStreetMap](https://www.openstreetmap.org/copyright) dan [panduan atribusi untuk game](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)
- [Sistem koordinat EPSG:32749](https://epsg.io/32749)
- [DEMNAS dari Badan Informasi Geospasial](https://www.big.go.id/content/produk/demnas)
- [React Three Fiber](https://r3f.docs.pmnd.rs/getting-started/introduction), [React Three Rapier](https://github.com/pmndrs/react-three-rapier), dan [Rapier Vehicle Controller](https://rapier.rs/javascript3d/classes/DynamicRayCastVehicleController.html)
- [Next.js di Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs) dan [WebSocket di Vercel Functions](https://vercel.com/docs/functions/websockets)
