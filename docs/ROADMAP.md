# Peta jalan: menuju rasa GTA

Ditulis 23 Desember 2026, diperbarui di hari yang sama setelah enam butir pertama dikerjakan.

## Kesimpulan

**Jangan perluas peta dulu.** Yang membuat GTA terasa hidup adalah kepadatannya: lalu lintas, orang yang punya kegiatan, cuaca, dan alasan untuk pergi ke suatu tempat. Kota yang lebih luas tetapi kosong akan terasa lebih sepi daripada sekarang. Isi dulu 2,8 km² yang ada sampai lolos syarat di bagian akhir, lalu perluas.

Kualitas gambar GTA VI tidak bisa dikejar di browser. Rasa bermain ala GTA V dalam satu distrik bisa.

## Yang sudah ada

- Turun dan naik mobil dengan pintu yang terbuka, jalan, lari, lompat, dan kamera bahu
- Delapan karakter pemain dengan pilihan warna dan motif pakaian dari menu jeda
- Tujuh model warga yang berjalan di trotoar dan menghindari mobil. Saat disapa, warga menanggapi jawaban pemain dalam bahasa Suroboyoan.
- Keterangan sejarah di Siola dan Hotel Majapahit
- Orang yang mulai, berhenti, dan berbalik dengan langkah yang wajar, telapak yang mengikuti trotoar, dan kepala yang menoleh
- Bangunan dengan isi ruangan di balik kaca, noda hujan, AC, balkon, dan talang; halaman dengan pagar, tenda kaki lima, pot, spanduk, dan gapura
- Delapan fasad khas Tunjungan yang dibuat dari foto rujukan, dari jembatan Tunjungan Romansa sampai Monumen Pers
- Lalu lintas enam jenis kendaraan yang berhenti di 23 simpang berlampu, dan kamera ETLE untuk pemain
- Motor dan mobil parkir yang bisa dipinjam
- Jam dan cuaca Surabaya saat ini, dari BMKG
- Narik: antar makanan dan penumpang dengan ongkos, tip, dan bintang
- Suara kota yang berubah menurut jam, hujan, dan keramaian
- HUD minimalis dengan pengaturan Layar bersih untuk menyembunyikan minimap dan informasi rutin
- Warga yang mengobrol, memotret, membaca pesan, duduk, dan menunggu bus
- Kota yang bereaksi: orang yang terserempet mengomel, yang tertabrak jatuh lalu bangun dan marah, sopir turun dari mobilnya, orang sekitar menonton dan merekam
- Tabrakan yang berbekas: penyok, lampu pecah, percikan, dan serpihan sampai diperbaiki di Garasi
- Gerobak, kursi plastik, pot, tong sampah, rambu, dan kerucut yang roboh saat ditabrak
- Hanya yang terlihat kamera yang digambar, termasuk melewati gedung yang tertutup gedung lain. Ini modal utama untuk memperluas peta

## Urutan pengembangan sebelum peta diperluas

Lalu lintas, motor, cuaca, detail jalan, misi, dan suara kota sudah dikerjakan. Yang berikutnya:

1. **Uji rasa oleh pemilik dan uji di ponsel.** Semua angka di bawah ini baru diukur di satu laptop, dan suara belum dinilai dengan telinga.
2. **Kemajuan dari misi.** Uang narik sudah bisa dibelanjakan untuk cat dan kendaraan di Garasi. Lanjutannya: helm, dan membuka pesanan yang lebih jauh.
3. **Koridor Tunjungan yang bisa dikenali.** Delapan fasad pertama sudah ada. Lanjutannya: sisa sisi barat, ubin trotoar kotak-kotak, dan hiasan lampu di atas jalan.
4. **Naik angkot dan Suroboyo Bus** sebagai penumpang, dengan rute dan halte.
5. **Tur sejarah 10 November** sebagai misi bercerita di Majapahit dan sekitarnya.
6. **Rekaman percakapan Suroboyoan dan pedagang keliling.** Suara jalan, burung, hujan, guntur, motor, pintu, dan langkah sudah memakai rekaman; dua hal itu belum ditemukan yang berlisensi bebas.

Pada 24 Desember 2026 pemilik meminta fitur baru ditahan dan tampilan didahulukan. Di hari yang sama pemilik meminta usulan supaya rasa bermainnya makin mirip GTA. Usulannya empat paket:

| Paket | Isi | Status |
| --- | --- | --- |
| 1. Kota Bereaksi | Orang tertabrak dan marah, tabrakan berbekas, benda jalan roboh | Disetujui, dikerjakan sebagai K11 |
| 2. Aturan jalan | Tilang, polisi lalu lintas, dan reputasi | Belum diputuskan pemilik |
| 3. Isi jalan kaki | Interaksi di warung dan tempat umum, kejadian acak | Belum diputuskan pemilik |
| 4. Cerita dan suasana | Misi bercerita, radio, kamera sinematik, dan stik | Belum diputuskan pemilik |

Batas untuk semua paket: tidak ada darah, kematian, atau kekerasan yang dijadikan tujuan. Orang yang tertabrak tetap memengaruhi rating usia bila game nanti dirilis.

### Pengganti "wanted level"

Kamera ETLE di lampu merah sudah ada dan menurunkan bintang saat narik. Usulan lanjutannya sistem **tilang** penuh: denda dalam rupiah, termasuk untuk melawan arah, dan polisi lalu lintas yang harus dihindari atau dibayar. Ketegangannya mirip GTA, cocok dengan kota nyata, dan tidak memerlukan kekerasan terhadap warga. Arah ini keputusan pemilik, dan memengaruhi rating usia bila game nanti dirilis.

## Yang realistis dan yang tidak

| Hal | GTA V / VI | Di browser |
| --- | --- | --- |
| Turun, naik, dan mengganti kendaraan | Ya | Ya |
| Kota nyata skala 1:1 | Kota rekaan | Ya, ini keunggulan proyek ini |
| Lalu lintas dan pejalan kaki | Ratusan, simulasi berlapis | Puluhan di sekitar pemain |
| Siang, malam, hujan | Ya | Ya, versi sederhana |
| Pencahayaan global real-time, ray tracing | Ya di VI | Tidak. Bisa didekati dengan cahaya yang dihitung sebelumnya, dan nanti WebGPU |
| Wajah dan gerak sekelas film | Ya | Tidak. Karakter sumber terbuka setara game sekitar satu generasi lebih lama |
| Interior semua gedung | Sebagian | Beberapa gedung pilihan, misalnya Siola |
| Main bersama | Ya | Mungkin untuk kelompok kecil, tetapi perlu server. Kerjakan terakhir |

## Syarat sebelum memperluas peta

Perluasan dimulai bila semua ini terpenuhi di wilayah sekarang:

- 60 FPS di kualitas sedang pada laptop pengembangan dengan lalu lintas dan warga menyala
- 30 FPS di satu ponsel kelas menengah sungguhan
- Pemain bisa berkeliling 15 menit tanpa kehabisan hal untuk dilakukan
- Rasa kemudi sudah disetujui pemilik

Setelah itu, urutan wilayah yang disarankan mengikuti jalan yang sudah tersambung:

1. Basuki Rahmat, Pemuda, dan Alun-Alun Surabaya
2. Tugu Pahlawan, Jembatan Merah, dan Kota Lama
3. Raya Darmo sampai Kebun Binatang dan patung Sura dan Baya
4. Kenjeran dan Jembatan Suramadu

Pipeline peta sudah bekerja per potongan 256 m, jadi perluasan sebagian besar soal data, pemeriksaan, dan bangunan ikonik.

## Aset

- **Orang**: Microsoft Rocketbox (MIT) masih punya lebih dari 100 karakter lain dengan rangka yang sama, jadi menambah warga hanya menambah unduhan.
- **Kendaraan**: enam jenis dibuat sendiri di Blender lewat `tools/models/carkit.py`. Jenis baru, misalnya truk atau taksi, cukup menambah satu daftar ukuran di `cars.py`.
- **CGTrader**: hindari untuk game web. Ketentuannya mensyaratkan model tidak bisa diambil pemain, sedangkan browser menerima berkasnya langsung.
