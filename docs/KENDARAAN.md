# Kendaraan: jenis, sumber, dan taksiran (K14)

Daftar jenis dan angkanya ada di `src/game/traffic/fleet.ts`. Bentuk semuanya orisinal, tanpa meniru merek. Nama usaha di badan kendaraan adalah rekaan.

## Jenis

| Golongan | Jenis | Bisa dikendarai |
|---|---|---|
| Roda dua bermesin | motor matik, motor bebek, motor sport, motor listrik, ojek berboks | matik, bebek |
| Tanpa mesin | sepeda, becak | belum |
| Mobil penumpang | hatchback, mobil kota, sedan, SUV, MPV | semua |
| Angkutan umum | taksi, angkot, minibus, bus kota | angkot, bus |
| Barang | pikap, truk boks, truk bak | pikap, truk boks |
| Khusus | ambulans (lewat sebagai lalu lintas biasa, sirene mati) | belum |

Taksi memakai badan sedan, ambulans memakai badan minibus, dan ojek memakai badan motor matik. Yang membedakan adalah warna, tulisan, pelat, dan pelengkapnya.

## Yang bersumber

- **Porsi motor.** Kendaraan terdaftar di Surabaya tahun 2025: 3,1 juta sepeda motor, 577,1 ribu mobil penumpang, 178,8 ribu truk, dan 284 bus ([GoodStats, mengutip BPS Jawa Timur](https://goodstats.id/article/10-daerah-dengan-kendaraan-bermotor-terbanyak-di-jawa-timur-surabaya-dominasi-eUzGp)). Ini jumlah terdaftar, bukan hitungan di jalan.
- **Matik, bebek, dan sport.** Penjualan 2025 menurut AISI: skutik 91,7 persen, bebek 4,46 persen, sport 3,51 persen, listrik di bawah 1 persen ([Carmudi](https://www.carmudi.co.id/journal/skutik-dominasi-pasar-penjualan-sepeda-motor-2025-tembus-64-juta-unit/)).
- **Pelat nomor.** Putih bertulisan hitam untuk perseorangan, kuning bertulisan hitam untuk angkutan umum, merah bertulisan putih untuk pemerintah; memuat nomor registrasi dan masa berlaku, dipasang di depan dan belakang ([Peraturan Polri 7/2021 pasal 44 dan 45](https://peraturan.go.id/files/bn476-2021.pdf)). Tanda biru untuk kendaraan listrik dari [Hukumonline](https://www.hukumonline.com/berita/a/siap-siap--warna-plat-nomor-kendaraan-akan-diganti-putih-lt62a1aa1e46ca3).
- **Trayek angkot.** Lyn D Joyoboyo–Pasar Turi–Sidorame, M Joyoboyo–JMP, O Keputih–JMP, dan P Joyoboyo–Kenjeran ([daftar trayek 2015](http://infoangkutandishub.blogspot.com/2015/08/transportasi-angkutan-lyn-kota-surabaya.html)). Daftarnya lama; trayek yang masih berjalan sekarang belum diperiksa.
- **Jurusan bus.** Purabaya–Perak dan Benowo–Tunjungan ([Suroboyo Bus](https://en.wikipedia.org/wiki/Suroboyo_Bus), [Trans Semanggi](https://en.wikipedia.org/wiki/Trans_Semanggi_Suroboyo)). Nama dan lambang layanan aslinya tidak dipakai.
- **Minibus.** Layanan pengumpan di Surabaya memakai minibus 10 sampai 16 kursi ([Wirawiri](https://en.wikipedia.org/wiki/Wirawiri_Suroboyo)).
- **Becak.** Becak masih beroperasi di Kota Lama dan Jalan Tunjungan ([Suara Surabaya](https://www.suarasurabaya.net/kelanakota/2026/200-lansia-di-surabaya-terima-becak-listrik-dari-prabowo-tapi-enggak-boleh-asal-narik/)).

## Yang masih taksiran

- Porsi tiap jenis per tingkat jalan. Hitungan lalu lintas per ruas jalan tidak ditemukan. Porsi mobil dinaikkan dari data pendaftaran supaya jalan yang hanya memuat puluhan kendaraan tetap beragam.
- Bebek dibuat lebih banyak daripada porsi penjualannya, karena motor lama masih beredar.
- Warna cat. Titik awalnya survei Mobil123 (putih 39, hitam 16, abu-abu 13 persen) yang tidak bertanggal.
- Warna badan angkot per lyn, warna taksi, dan warna bus. Bus merah mengikuti permintaan pemilik.
- Ukuran huruf dan pelat, serta angka pertama nomor polisi menurut golongan kendaraan.
- Sedikitnya truk di dalam kota. Aturan jam truk yang berlaku tidak ditemukan.
