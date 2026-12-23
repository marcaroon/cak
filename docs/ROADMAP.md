# Peta jalan: menuju rasa GTA

Ditulis 23 Desember 2026, diperbarui di hari yang sama setelah enam butir pertama dikerjakan.

## Kesimpulan

**Jangan perluas peta dulu.** Yang membuat GTA terasa hidup adalah kepadatannya: lalu lintas, orang yang punya kegiatan, cuaca, dan alasan untuk pergi ke suatu tempat. Kota yang lebih luas tetapi kosong akan terasa lebih sepi daripada sekarang. Isi dulu 2,8 km² yang ada sampai lolos syarat di bagian akhir, lalu perluas.

Kualitas gambar GTA VI tidak bisa dikejar di browser. Rasa bermain ala GTA V dalam satu distrik bisa.

## Yang sudah ada

- Turun dan naik mobil dengan pintu yang terbuka, jalan, lari, lompat, dan kamera bahu
- Tujuh model warga yang berjalan di trotoar, menghindari mobil, dan bisa disapa dalam bahasa Suroboyoan
- Keterangan sejarah di Siola dan Hotel Majapahit
- Delapan fasad khas Tunjungan yang dibuat dari foto rujukan, dari jembatan Tunjungan Romansa sampai Monumen Pers
- Lalu lintas enam jenis kendaraan yang berhenti di 23 simpang berlampu, dan kamera ETLE untuk pemain
- Motor dan mobil parkir yang bisa dipinjam
- Jam dan cuaca Surabaya saat ini, dari BMKG
- Narik: antar makanan dan penumpang dengan ongkos, tip, dan bintang
- Suara kota yang berubah menurut jam, hujan, dan keramaian
- HUD minimalis: minimap, kecepatan, dan dua baris kecil info misi
- Hanya yang terlihat kamera yang digambar, termasuk melewati gedung yang tertutup gedung lain. Ini modal utama untuk memperluas peta

## Menyempurnakan ide yang sudah dibuat

| Perbaikan | Alasan | Ukuran |
| --- | --- | --- |
| Animasi mulai, berhenti, dan berbalik | Sekarang badan langsung berputar. Ini pembeda terbesar antara "bisa jalan" dan "terasa GTA" | Sedang |
| Telapak kaki menyesuaikan kerb dan tangga | Rocketbox sudah punya tulangnya, dan IK dua tulang sudah ada di kode | Kecil |
| Kepala warga menoleh ke pemain | Murah, tetapi membuat orang terasa sadar | Kecil |
| Warga punya kegiatan: duduk di kafe, menunggu, mengobrol berdua, memotret | Orang yang hanya lewat cepat terasa seperti hiasan | Sedang |
| Pilihan jawaban saat menyapa | Pintu masuk untuk misi | Sedang |
| Pilih karakter dan pakaian pemain | Tujuh model lain sudah siap dipakai | Kecil |
| Pengaturan "layar bersih" yang juga menyembunyikan minimap | Untuk pemain yang hafal jalan dan untuk merekam video | Kecil |

## Urutan pengembangan sebelum peta diperluas

Lalu lintas, motor, cuaca, detail jalan, misi, dan suara kota sudah dikerjakan. Yang berikutnya:

1. **Uji rasa oleh pemilik dan uji di ponsel.** Semua angka di bawah ini baru diukur di satu laptop, dan suara belum dinilai dengan telinga.
2. **Kemajuan dari misi.** Uang narik sekarang hanya dicatat. Beri kegunaan: membeli kendaraan, helm, atau warna cat, dan membuka pesanan yang lebih jauh.
3. **Koridor Tunjungan yang bisa dikenali.** Delapan fasad pertama sudah ada. Lanjutannya: sisa sisi barat, ubin trotoar kotak-kotak, dan hiasan lampu di atas jalan.
4. **Naik angkot dan Suroboyo Bus** sebagai penumpang, dengan rute dan halte.
5. **Tur sejarah 10 November** sebagai misi bercerita di Majapahit dan sekitarnya.
6. **Rekaman suara asli** berlisensi bebas untuk ambien dan percakapan, menggantikan sebagian suara sintetis.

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
