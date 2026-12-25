# Validasi

Dijalankan pada 25 Desember 2026 pada peta versi `2026.12.25-1`, sesudah K12 sampai K17 digabung dan waktu muat dipercepat.

## Ringkasan

| Pemeriksaan | Hasil |
| --- | --- |
| `npm ci` dari lockfile di folder kosong | Berhasil pada tahap MVP; lockfile belum berubah sejak itu |
| ESLint, TypeScript | Tanpa error |
| Tes unit (Vitest) | 472 dari 472 lulus |
| Tes pipeline (pytest) | 43 dari 43 lulus |
| Validasi peta | 22 dari 22 lulus |
| Production build | Berhasil |
| Tes browser (Playwright, Chrome 159) | 47 dari 47 lulus di port 3118 dengan 1 worker, sesudah naik kerb diperbaiki dan digabung dengan percepatan waktu muat. Tes mencegat becak tidak stabil: gagal 3 dari 10 kali sebelum naik kerb diperbaiki dan 2 dari 8 kali sesudahnya |

## Waktu muat di koneksi lambat

Diukur di laptop pengembangan dengan Chrome 159. Build lama dan baru dijalankan bergantian lewat perantara yang membatasi seluruh unduhan, jeda 60 ms per permintaan, dengan pemampatan seperti di Vercel. Tiap angka dari satu kali muat.

| Jalur | Lama | Baru |
| --- | --- | --- |
| 4 Mbps, dari halaman awal, sesudah 5 detik memilih mode | 21,3 detik | 10,6 detik |
| 4 Mbps, langsung ke `/play` | 21,8 detik | 15,8 detik |
| 25 Mbps, langsung ke `/play` | 10,7 detik | 9,4 detik |
| 2 Mbps dengan jeda 250 ms, dari halaman awal, sesudah perbaikan worker di bawah | 40,3 detik | 22,3 detik |
| Terunduh saat permainan mulai | 8,4 MB | 5,5 MB |

| Yang diubah | Sebelum | Sesudah |
| --- | --- | --- |
| `khas.glb`: titik disimpan sebagai selisih, tekstur WebP, dan tidak lagi ditunggu | 2.284 KB, wajib | 626 KB, menyusul |
| `tunjungan.glb` | 1.210 KB | 400 KB |
| Mobil pemain | 209 KB | 102 KB |
| Kendaraan lain | 64 sampai 291 KB | 38 sampai 183 KB |
| Peta, model, dan pemain mulai diunduh | sesudah `/play` terbuka, sebagian berurutan | sejak halaman awal, bersamaan |

Titik gedung bergeser paling jauh 0,5 mm dan titik kendaraan tidak bergeser. Foto enam tempat dari sudut yang sama tidak menunjukkan perbedaan pada gedungnya.

**Pengujian online menemukan antrean yang tidak terlihat di laptop.** Versi pertama terbit pada 25 Desember 2026 dan siap dalam 18 sampai 52 detik, karena koneksi laptop saat itu tersendat. Rekamannya menunjukkan skrip kecil milik worker penyusun kota baru diminta sesudah semua model selesai, lalu tertahan 24 detik di belakang `khas.glb` dan kendaraan. Sekarang worker dinyalakan sejak halaman awal, dan yang tidak wajib menunggu sampai kota di sekitar pemain tersusun. Perbaikan ini terbit pada hari yang sama. Di versi online urutannya sudah benar: skrip worker diminta bersamaan dengan model, dan `khas.glb` baru sesudah kota tersusun. Waktunya belum bisa dinilai, 24 sampai 40 detik, karena internet laptop saat itu putus-putus: laju 28 sampai 324 KB per detik dan satu dari delapan ping hilang. Pada satu kali muat, sembilan permintaan pertama gagal dan permainan mengambilnya lagi sendiri.

**Diukur lagi sesudah perbaikan naik kerb terbit**, 25 Desember 2026 sore, dengan laju 350 sampai 430 KB per detik dan tanpa ping yang hilang:

| Cara membuka versi online | Siap dikendarai |
| --- | --- |
| Dari halaman awal, menekan mulai sesudah 5 detik | 8,8 detik (satu kali) |
| Langsung ke `/play` di browser yang bersih | 16,3, 23,7, dan 31,7 detik |

Pada yang 31,7 detik, skrip permainan sendiri baru selesai diunduh pada detik ke-14. Pada yang 16,3 detik, model dan pemain selesai diunduh pada detik ke-6, tetapi kota baru tersusun pada 11,5 dan permainan mulai pada 16,3. Jadi sisanya bukan unduhan; sebabnya belum dicari.

**Satu tes browser gagal di putaran pertama**, yaitu duduk di bangku dengan layar sentuh. Rekamannya menunjukkan pemain tersangkut di tepi kerb. Gerak yang sama diulang di kedua build dari titik yang sedikit diacak: build lama gagal 14 dari 789 kali, build baru 25 dari 792. Jadi bug ini sudah ada sebelumnya. Perbaikannya di "Naik kerb".

**Akibatnya:** pengunjung yang hanya membuka halaman awal ikut mengunduh sekitar 4 MB, kecuali bila mode hemat data browsernya menyala. **Belum diuji:** ponsel fisik.

## Naik kerb

Pemain yang berdiri di tepi kerb bisa tersangkut, lalu muncul "Tempatnya terhalang". Jejak gerak per langkah menunjukkan tiga sebab:

- **Badan yang bertumpu di bibir trotoar dianggap melayang.** Rapier menjawab tidak menapak, sehingga laju jatuhnya menumpuk sampai 20 m/detik di tempat dan menghapus gerak maju. Posenya pun ikut tampak jatuh.
- **Langkah serong meluncur di sepanjang kerb.** Titik yang diperiksa berada searah badan, dan pada arah serong titik itu masih jatuh di aspal.
- **Sisa naik di bawah 2 cm tidak dikenali.**

Diukur di peta asli dengan fisika yang sama seperti game, tanpa grafis, titik dan arah acak yang sama untuk kedua versi:

| Percobaan | Sebelum | Sesudah |
| --- | --- | --- |
| Menuju bangku yang di depannya ada kerb: tersangkut | 154 dari 1.416 | 0 dari 1.416 |
| Naik kerb dari jarak sampai 0,8 m, serong sampai 69°: tidak sampai di trotoar | 1.071 dari 1.819 | 1 dari 1.819 |
| Turun kerb: tidak sampai di aspal | 3 dari 1.428 | 0 dari 1.428 |

- Satu yang tersisa tidak tersangkut: ia sampai di ujung lintasan dalam 1,5 detik, dengan kaki 1,6 cm di bawah trotoar.
- Sentakan maju di atas 5 m/detik saat berjalan atau jongkok naik kerb: sebelumnya pada 26 lintasan, sekarang tidak ada.
- Di Chrome, 792 percobaan pada 44 kursi dalam 200 m dari titik awal: tidak ada yang tersangkut di kerb. 76 berakhir jauh dari tujuan karena titik mulainya di dalam gerobak; di simulasi, kursi yang sama gagal sama banyak sebelum dan sesudah.

## Penggabungan K12 sampai K17

Keenam cabang digabung satu per satu, lalu peta dibangun ulang sekali dari gabungannya. Peta 7,29 MB, atau 2,48 MB dengan gzip.

**Yang ditemukan dan diperbaiki sesudah digabung:**

- **Warga menembus pohon, tempat sampah, gerobak, dan motor parkir.** Di trotoar 2 m tidak ada sisa jalur, jadi mereka berjalan lurus. Waktu di dalam benda turun dari 0,9 sampai 3,4% menjadi 0. Dalam 32 simulasi masing-masing 3 menit, berbalik arah turun dari 7.005 menjadi 175 kali, dan yang menyeberang tetap setara: 63 menjadi 59.
- **Warga muncul di balik muka gedung di Tunjungan** lalu berjalan bolak-balik di dalamnya.
- **Warga menunggu tanpa batas di depan pemain yang berdiri di jalurnya.** Tesnya mencatat lebih dari 12 detik di tiga tempat. Kini mereka menunggu sekitar 2 detik, lalu menyelinap lewat atau berbalik.
- **Taman menindih halaman gedung resmi** seperti Grahadi dan Balai Kota. Halaman resminya kini didahulukan.
- **Memori dan waktu muat membengkak.** Lihat di bawah.

**Performa.** Build `master` lama dan build gabungan dijalankan bergantian di komputer yang sama, masing-masing sekali 25 detik, kualitas sedang, 1920 × 1080. Komputernya sedang dipakai program lain, jadi yang berarti adalah selisihnya, bukan angkanya.

| Ukuran | Siang, lama | Siang, gabungan | Malam hujan, lama | Malam hujan, gabungan |
| --- | --- | --- | --- | --- |
| FPS median | 59,88 | 59,88 | 59,88 | 59,88 |
| Waktu frame P95 | 33,3 ms | 33,4 ms | 33,5 ms | 33,6 ms |
| Frame dalam 25 detik | 1.392 | 1.276 | 1.252 | 1.175 |
| Resolusi otomatis di akhir | 1536 × 864 | 1344 × 756 | 1536 × 864 | 1344 × 756 |
| Segitiga terbanyak | 487 ribu | 663 ribu | 497 ribu | 636 ribu |

Gabungannya 6 sampai 8% lebih sedikit frame dan satu tingkat resolusi lebih rendah. Waktu siap dikendarai, nilai tengah dari tiga kali muat bergantian, 11,3 detik; `master` lama 10,7 detik. Pada pengukuran kelancaran di atas selisihnya sampai 2,8 detik. Unduhan awal 9,0 MB, sebelumnya 6,2 MB; tambahannya terutama model tempat khas (2,3 MB).

Yang diubah supaya hasilnya setipis itu:

| Perubahan | Sebelum | Sesudah |
| --- | --- | --- |
| Salinan mesh di RAM dilepas sesudah diunggah ke kartu grafis | 363 MB | 274 MB |
| Mesh kota disusun langsung ke larik berukuran tetap; hasilnya sama persis | 311 ms per potongan | 155 ms |
| Pot, jeruji, kursi, dan benda kecil lain hanya digambar dari dekat | 1,44 juta segitiga di delapan potongan | 610 ribu bila dilihat dari jauh |
| Tekstur kota dilukis sejak peta mulai diunduh, dan potongan awal diminta sekaligus | siap 12,9 detik | 11,3 detik |
| Tiang tabrakan hanya dipasang dalam 100 m dari pemain | 2.826 tiang di satu uji | hanya yang dekat |

**Belum diuji:** ponsel fisik, dan pengukuran di komputer yang tidak terbebani.

## Versi online

Diuji 25 Desember 2026 di <https://cak-surabaya.vercel.app> dengan Chrome 159 dari laptop pengembangan. Permainan jalan tanpa error, dan cuaca BMKG terbaca dari server Vercel di Singapura.

Angka berikut dari versi pertama, sebelum waktu muat dipercepat. Siap dikendarai dalam 13,9 dan 15,8 detik pada dua pengukuran berurutan. Dua pengukuran sebelumnya 50,6 dan 78,1 detik, hampir seluruhnya menunggu unduhan saat koneksi sedang lambat. Berkas terbesar di unduhan awal adalah `khas.glb`, 2,3 MB.

Sesudah ganti nama, tes unit 440 dari 440 lulus dan 13 tes browser yang terkait lulus. Satu tes gerak ternyata bergantung pada keberuntungan: kaki meluncur sampai 37 cm bila pemain berputar lalu berjalan dari awal langkah tertentu. Kini 10 cm dari awal langkah mana pun, dan kasus terburuknya diuji tetap.

## Ukuran jalan, taman, dan detail kecil (K17)

Diperiksa di cabang K17 pada peta sementara `2026.12.23-4-k17`, sebelum digabung.

| Pemeriksaan | Hasil |
| --- | --- |
| ESLint, TypeScript, production build | Tanpa error |
| Tes unit | 281 dari 281 lulus |
| Tes pipeline | 28 dari 28 lulus |
| Validasi peta | Semua lulus |
| Tes browser | 36 dari 36 lulus di port 3117 dengan 2 worker |

Foto sebelum dan sesudah dari sudut yang sama dibandingkan di 21 jalan, tiga taman, Bambu Runcing, dan lahan parkir dekat Plemahan Besar. Pemuda, Embong Gayam, dan Undaan Wetan belum terfoto.

| | Sebelum | Sesudah |
| --- | --- | --- |
| Pohon | 1.204 | 1.636 |
| Lampu | 1.348 | 1.578 |
| Papan nama jalan dan tempat | 84 | 102 |
| Perabot jalan | 4.711 | 7.346, sepertiganya semak |
| Tutup bak kontrol | 0 | sekitar 1.350 |

**Performa.** Versi sebelum dan sesudah K17 diukur bergantian, masing-masing dua kali 40 detik, kualitas sedang. Komputernya sedang dipakai sesi lain, jadi resolusi otomatis turun ke 1344 × 756 pada kedua versi.

| Ukuran | Siang, sebelum | Siang, K17 | Malam hujan, sebelum | Malam hujan, K17 |
| --- | --- | --- | --- | --- |
| FPS median | 59,88 | 59,88 | 59,88 | 59,88 |
| Waktu frame P95 | 33,4 ms | 33,5 ms | 33,6 ms | 33,8 ms |
| Frame dalam 40 detik | 1.973 dan 2.004 | 1.886 dan 1.941 | 1.920 dan 1.846 | 1.760 dan 1.801 |
| Segitiga terbanyak | 522 ribu | 582 ribu | 503 ribu | 565 ribu |

K17 menurunkan jumlah frame sekitar 4% di siang hari dan 5% di malam hujan. Satu pengukuran siang lain bertahan di 1920 × 1080 dengan median 59,88. Pengukuran di komputer yang tidak terbebani belum dilakukan.

Yang ditemukan dan diperbaiki saat menguji:

- **Kendaraan dari Jalan Baliwerti dianggap melanggar lampu Jalan Praban.** Kedua garis hentinya berdekatan di simpang serong. Aturan yang sama menilai pemain. Kini hanya garis yang searah laju yang dihitung, dan ada tesnya.
- **Warga berjalan terlalu dekat tembok di trotoar 2 m.** Jalurnya kini di antara tiang dan tembok.
- **Taman terisi di dalam Hotel Majapahit.** Halaman dalamnya tercatat sebagai taman di OSM; kini dilewati.
- **Asap knalpot tidak terlihat dan merpati tampak seperti segitiga kertas.** Warna asap sama dengan aspal. Kini asap bensin abu-abu muda, asap solar gelap, dan merpatinya berbadan utuh. Tabel tes di atas diulang sesudahnya; FPS diukur sebelum perbaikan ini.

**Belum diuji:** merpati yang sedang terbang belum tertangkap foto dari dekat, dan kemiripan ukuran di lapangan. 22 dari 24 lebar trotoar adalah taksiran dari ruang di denah OSM.

## Kampung dan gang (K13)

Dijalankan 25 Desember 2026 di cabang `claude/k13-kampung-8d0a9e`, peta `2026.12.23-4-k13`.

| Pemeriksaan | Hasil |
| --- | --- |
| ESLint, TypeScript, build | Tanpa error |
| Tes unit | 245 dari 245 lulus |
| Tes pipeline | 20 dari 20 lulus |
| Validasi peta | 21 dari 21 lulus, termasuk satu pemeriksaan baru: tidak ada rumah, tembok, motor, atau perabot di jalur jalan gang |
| Tes browser | Ke-36 tes pernah lulus pada build yang sama, tetapi tidak dalam satu putaran: dengan 3 worker 16 lulus dan 20 gagal; ke-20 itu lulus semua saat diulang dengan 1 worker |

- **Tes browser dengan 3 worker belum bisa diandalkan di laptop ini.** Kegagalan yang tercatat berupa batas waktu terlampaui. Tiga tes di antaranya juga gagal pada kode sebelum K13 (`b64bf7a`) dengan cara jalan yang sama. Tidak ada tes atau batas waktu yang dilonggarkan.
- Enam titik foto dilihat dari tinggi mata sebelum dan sesudah, ditambah malam, dua gapura, pos kamling, warung, dan musala. **Kemiripannya baru dinilai Claude dengan mata.**
- Isi peta: 343 ruas gang sepanjang 35,2 km, 4.132 rumah pengisi, 2.280 motor di gang, 91 gapura bernama, 222 warung, 34 musala, 58 pos kamling, dan 588 makam. **Letak rumah pengisi dan isi gang karangan yang wajar, bukan survei.** Watak kampung ditaksir dari ukuran denah dan jarak ke Kali Mas.

Performa, kualitas sedang 1920 × 1080, siang, laptop dicolok, build lama dan K13 diukur bergantian (K13, lama, K13):

| Ukuran | Sebelum K13 (2 kali) | K13 (4 kali) |
| --- | --- | --- |
| FPS median | 59,88 | 59,88 |
| Waktu frame P95 | 17,2 dan 33,2 ms | 16,9 sampai 33,2 ms |
| Frame di atas 33 ms | 45 dan 56 | 25 sampai 62 |
| Resolusi di akhir | 1920 × 1080 dan 1632 × 918 | 1728 × 972 sampai 1824 × 1026 |
| Segitiga terbanyak | 477 ribu | 632 ribu |
| Siap dikendarai, rata-rata | 10,0 detik | 11,6 detik |

- Dua pengukuran K13 sebelumnya hanya 56,5 dan 56,2 FPS median. Hampir semua frame-nya kelipatan 17,8 ms, seolah detak layar Chrome melambat, tetapi patokan halaman kosong tidak diambil saat itu, jadi **sebabnya belum terbukti**. Pada pengukuran di tabel, halaman kosong berdetak 16,7 ms.
- Berjalan 8 m/detik di dalam gang selama 9 detik: median 16,6 sampai 16,7 ms di Plemahan dan satu gang kedua, siang dan malam. P95 siang 23,8 dan 25,3 ms, malam 19,8 dan 18,3 ms. Diukur sebelum tekstur kampung dipindah ke worker kedua. Tiga gang lain baru diukur dengan kamera diam.
- **Pemuatan lebih lambat sekitar 1,6 detik.** K13 menambah 16 lapisan tekstur yang digambar saat runtime, dan waktu menyusun geometri seluruh kota kira-kira dua kali lipat. Tekstur kampung sudah digambar worker kedua; keuntungannya tidak terukur jelas.

## Lokasi asli dan tinggi gedung (K12)

Diuji 24 dan 25 Desember 2026 di cabang `claude/k12-lokasi-asli-006c46`, peta `2026.12.23-4-k12`. Belum digabung ke `master`, jadi ringkasan di atas tidak mencakupnya.

| Pemeriksaan | Hasil |
| --- | --- |
| Validasi peta | 21 dari 21 lulus |
| Tes pipeline (pytest) | 21 dari 21 lulus |
| Tes unit (Vitest) | 247 dari 247 lulus |
| ESLint, TypeScript, build | Bersih |
| Gedung yang tingginya hanya ditaksir | 364 dari 11.219 (3,24%), sasaran di bawah 10% |
| Tes browser, 3 worker, laptop sibuk | 16 dari 36 lulus |
| 20 tes yang gagal itu, diulang dengan 1 worker di build yang sama | 20 dari 20 lulus |
| 20 tes yang sama di versi sebelum K12, 3 worker | 8 gagal |

**Tes browser belum pernah lulus 36 sekaligus.** Tiap tes sudah lulus di build yang sama, tetapi dalam dua kali jalan. Kebanyakan kegagalan berupa batas waktu, dan versi sebelum K12 juga gagal pada keadaan serupa. K12 bisa ikut memperberatnya, karena waktu muatnya bertambah.

Performa diukur bergantian dengan versi sebelum K12 (`b64bf7a`), kualitas sedang, 1920 × 1080, 32 detik, Iris Xe, sementara sesi lain ikut memakai laptop:

| | Sebelum, 1 | K12, 1 | Sebelum, 2 | K12, 2 |
| --- | --- | --- | --- | --- |
| FPS median | 59,88 | 59,88 | 59,88 | 59,88 |
| Waktu frame P95 | 33,4 ms | 33,4 ms | 33,3 ms | 33,3 ms |
| Frame di atas 33 ms | 79 | 110 | 61 | 28 |
| Draw call, terbanyak | 320 | 335 | 318 | 315 |
| Segitiga, terbanyak | 490 ribu | 561 ribu | 464 ribu | 539 ribu |
| Unduhan sampai bisa menyetir | 6,18 MB | 8,47 MB | 6,18 MB | 8,47 MB |
| Siap dikendarai | 12,8 dtk | 14,3 dtk | 13,1 dtk | 17,1 dtk |

- Saat laptop lebih sepi, K12 mencatat P95 16,8 ms dan satu frame di atas 33 ms.
- **K12 memperlambat pemuatan 1,4 dan 4,0 detik** pada dua pasang pengukuran ini. Jumlah shader hampir sama; bagian mana yang menambah waktu belum diukur terpisah. Waktu muat saat laptop sepi belum diukur.

Kesembilan tempat khas dan gedung umum dipotret di browser, lalu dibandingkan dengan foto di `docs/CREDITS.md`.

| Tempat | Yang mengikuti sumber | Yang ditaksir atau direka |
| --- | --- | --- |
| Tunjungan Plaza, BG Junction, JW Marriott | Denah OSM, bentuk utama dan warna dari foto | Rincian fasad; sebagian tinggi menara, karena sumbernya bertentangan |
| Grahadi, Balai Kota, Balai Pemuda, Bambu Runcing | Bentuk, warna, dan susunan muka dari foto | Ukuran halaman, letak palem, sisi belakang |
| Masjid Peneleh | Denah OSM, atap tajug, menara rangka | Tinggi atap dan letak menara |
| Pasar Genteng | Denah dan tinggi | **Seluruh mukanya**, karena foto masa kini berlisensi terbuka belum ditemukan. Jadi kemiripannya belum bisa dinilai |

**Belum diuji:** ponsel fisik, dan penilaian pemilik tentang kemiripannya.

## Gerak dan interaksi pemain (K16)

Diuji 25 Desember 2026 di cabang `claude/k16-pemain-44259f`, port 3116, sebelum digabung ke `master`.

| Pemeriksaan | Hasil |
| --- | --- |
| ESLint, TypeScript, production build | Bersih dan berhasil |
| Tes unit | 257 dari 257 lulus, termasuk `acts.test.ts` dan `moves.test.ts` yang baru |
| Tes browser, 2 worker | 45 dari 45 lulus. Putaran sebelumnya 44 dari 45, dan ulangan `dialog.spec` 8 dari 9: rekaman ulangan menunjukkan petunjuk berganti dari "Sapa" ke "Duduk" tepat saat E ditekan. Permainannya diperbaiki (tombol masih menyapa 0,4 detik sesudah petunjuknya berganti), tesnya tidak diubah; sesudah itu `dialog.spec` lulus 15 dari 15 |
| Tangan di puncak pagar 1,15 m | Telapak 2 cm dari puncak, di bawah 8 cm selama 10 sampai 14 langkah simulasi (sebelumnya 7 cm, 4 langkah) |
| Kursi | Semua contoh kursi berada paling jauh 5 cm dari bidang dudukannya, diperiksa pada seperlima potongan peta |

FPS, sedang, 1080p, Iris Xe, Chrome tanpa jendela (diukur pada `a0fda9d`, sebelum perbaikan tombol menyapa; tidak diukur ulang):

| Keadaan | FPS median | P95 | Frame di atas 33 ms | Resolusi akhir |
| --- | --- | --- | --- | --- |
| Berkendara 60 dtk, siang cerah | 59,88 | 16,8 ms | 18 | 1920 × 1080 |
| Berkendara 30 dtk, malam hujan | 59,88 | 33,3 ms | 23 | 1728 × 972 |
| Berlari 20 dtk, siang cerah | 59,88 | 16,9 ms | 9 | 1824 × 1026 |
| Berlari 20 dtk, malam hujan | 59,88 | 33,3 ms | 30 | 1728 × 972 |
| Swafoto 10 dtk, siang cerah | 59,88 | 33,3 ms | 20 | 1824 × 1026 |
| Swafoto 10 dtk, malam hujan | 59,88 | 50 ms | 50 | 1536 × 864 |
| Basket 10 dtk, siang cerah | 59,88 | 16,9 ms | 2 | 1920 × 1080 |
| Basket 10 dtk, malam hujan | 59,88 | 16,9 ms | 1 | 1632 × 918 |

- Swafoto malam hujan paling berat: mediannya tetap 60, tetapi sekitar satu dari sembilan frame tersendat.
- Difoto dan diperiksa mata: duduk, jongkok, bersandar, pagar, jajan, ketus, ponsel, kamera, swafoto, album, halte, angkot, dan basket dengan papan ketik di 1280 × 720; ponsel, swafoto, dan berjalan dengan sentuh di 844 × 390; jajan dan ketus dengan sentuh di 640 × 360; bersandar, pagar, angkot, dan basket dengan sentuh di 640 × 360 saat malam hujan.
- Belum diuji: naik becak (menunggu kendaraan K14), ponsel sungguhan, serta rasa gerak dan kamera oleh pemilik. Kalimat Suroboyoan yang baru belum diperiksa penutur asli.

## Kendaraan (K14)

Diperiksa di cabang `claude/k14-kendaraan-80a32d`, Chrome 159, Iris Xe, kualitas sedang.

| Pemeriksaan | Hasil |
| --- | --- |
| Lint, tipe, tes unit, build | Lulus; 310 tes unit |
| Tes browser lengkap, dua pekerja | 37 dari 37 lulus pada kode akhir |
| Dua puluh jenis difoto dari depan, belakang, dan jauh, siang dan malam | Tampil benar; lampu kiri dan kanan menyala bersama; sepeda dan becak tanpa lampu |
| Lima kendaraan baru pemain difoto dari dua sisi | Tampil benar |
| Menu Garasi di 1280 × 720, 844 × 390, 640 × 360 | Muat tanpa digulir di ketiganya; di layar pendek daftarnya dua kolom dan tidak menutupi kendaraan |
| Unduhan sebelum permainan mulai | 6,13 MB, dibanding 6,18 MB pada K11. Jenis langka (0,46 MB) menyusul, dan bisa ikut terhitung bila tiba tepat saat hitungan mundur (6,6 MB) |
| Semua yang diunduh sampai kendaraan pinjaman lengkap | 11,6 MB |

| Suasana, 1080p, mode bebas | FPS median | P95 | Frame di atas 33 ms |
| --- | --- | --- | --- |
| Siang cerah, 30 detik | 59,88 | 33,3 ms | 33 |
| Malam hujan, 30 detik | 59,88 | 33,3 ms | 59 |
| Malam hujan, 25 detik, dua ulangan | 59,88 dan 59,88 | 17,2 dan 33,2 ms | 9 dan 27 |

- Draw call paling banyak 345 dan segitiga 508 ribu, naik dari sekitar 321 dan 445 ribu. Kualitas sedang menurunkan resolusi sendiri sampai 1536 × 864 pada satu pengukuran.
- Pada pengukuran malam pertama ada dua sendatan 563 dan 403 ms di dua detik awal. Dua ulangan tidak mengulangnya (terburuk 50 dan 266 ms). Penyebabnya belum dipastikan.
- Pada pengukuran ini `master` tidak dibangun ulang; pembandingnya angka K11.
- Tiga rangkaian tes browser sebelumnya gagal di 9, 3, dan 3 tes. Tiga cacat nyata ditemukan dan diperbaiki: Garasi harus digulir di ponsel, kolomnya sempat menutupi mobil, dan motor yang dipinjam bisa motor sebelahnya. Sisanya kehabisan waktu atau melewatkan tulisan yang tampil sebentar. Sesudah itu `master` dan K14 dijalankan bergantian tiga kali: 36/36 dan 37/37 setiap kali, jadi sisanya diduga karena beban komputer.
- FPS dan ukuran unduhan diukur sebelum perbaikan terakhir (susunan Garasi, pilihan motor parkir, urutan muat warga) dan tidak diulang.
- **Belum diuji:** rasa setir oleh pemilik, suara kendaraan baru dengan telinga, dan ponsel fisik.

## Kamera saat berbelok

Pemilik melaporkan pusing di jalan yang berbelok-belok. Gerak mobil yang sama diputar ulang untuk tiga kamera di lintasan uji, dengan hatchback:

| Ukuran | Sebelum K11 | K11 | Sekarang |
| --- | --- | --- | --- |
| Zigzag 50 km/jam, putaran tercepat | 66°/detik | 133°/detik | 34°/detik |
| Zigzag 50 km/jam, total layar berputar | 123° | 273° | 51° |
| Belok 90° dari 40 km/jam, sentakan terbesar | 350°/detik² | 904°/detik² | 210°/detik² |
| Belok 90° dari 40 km/jam, mobil menyamping di layar | 12° | 21° | 31° |

- Saat zigzag, mobilnya sendiri berputar sampai 87°/detik. Kamera K11 berputar lebih cepat daripada mobilnya; itulah yang memusingkan.
- Imbalannya: jalan tujuan masuk layar 0,2 detik lebih lambat daripada kamera sebelum K11. Dari foto belok kiri ke gang di Jalan Tunjungan dan belok kanan dari Genteng Kali, jalannya tetap terlihat sebelum belokan selesai.
- `tests/unit/camera.test.ts` memeriksa mobil dan motor pada 60 dan 30 FPS, dan gagal pada kamera K11.
- **Nyaman atau tidaknya belum dinilai pemilik.**

## Kota Bereaksi (K11)

Dicoba di browser dengan skrip yang menempatkan kendaraan, menabrakkannya, lalu memotret dan mencatat keadaan orangnya.

| Kejadian | Hasil |
| --- | --- |
| Menyenggol orang pelan | Terhuyung, menggebrak kap, lalu mengomel |
| Menabrak orang di 32 km/jam | Jatuh, bangun sendiri, pincang, lalu memaki |
| Menabrak motor dari belakang di 36 km/jam | Pengendaranya terlempar dengan helm tetap di kepala |
| Menerjang gerobak | Gerobak roboh, penjualnya menghindar lalu marah soal dagangannya |
| Berlari menabrak orang di trotoar | Terhuyung dan mengomel sebentar |
| Memperbaiki bodi di Garasi | Penyok hilang dan saldo berkurang sesuai ongkosnya; tombolnya mati bila uangnya kurang |
| Meminjam motor parkir yang sudah penyok | Penyoknya ikut, dan tidak tercatat sebagai penyok kendaraan milikmu |
| Kejar Waktu sampai 12 checkpoint, lalu diulang | Selesai tanpa galat, dengan pengemudi otomatis |

Jarak maju yang dibutuhkan untuk berbelok 90° dari 40 km/jam sambil menahan gas dan setir:

| Kendaraan | Sebelum | Sesudah |
| --- | --- | --- |
| Hatchback | 17,6 m | 8,0 m |
| Motor | 20,6 m | 10,0 m |
| MPV | Tidak dicatat | 8,0 m |
| Pikap | Tidak dicatat | 8,9 m |
| Angkot | Tidak dicatat | 9,0 m |
| Bus | Tidak dicatat | 12,4 m |

Di browser, mobil masuk dari Jalan Tunjungan ke gang selebar 6 m pada 40 km/jam tanpa menyentuh tembok dan tanpa mundur. Pada 57 km/jam dengan setir yang terlambat, sudut seberang masih tersenggol; di situ pemain memang perlu mengerem. **Rasanya belum dinilai pemilik.**

Yang ditemukan dan diperbaiki saat menguji:

- **Hanya satu sisi lampu yang menyala.** Panel lampu di sisi cermin menghadap ke dalam pada semua kendaraan. Keenam model dibangun ulang, lalu dipotret malam hari dari depan dan belakang. `tests/unit/lamps.test.ts` gagal pada model lama dan lulus pada yang baru.
- **Keluar ke halaman awal memunculkan `RuntimeError: unreachable`.** Dunia fisika dibebaskan sebelum permainan selesai membersihkan diri, jadi sisa pembersihannya tidak pernah jalan. Sesudah diperbaiki, keluar dan masuk dua kali tidak memunculkan galat.
- **Pengendara hilang saat banyak motor jatuh bersamaan.** Paling banyak empat orang turun ke jalan sekaligus. Pengendara kelima dulu lenyap dan motornya jalan sendiri; kini ia tetap di motornya.
- **Penjual gerobak memakai umpatan yang salah.** Menghindar menghapus sebab marahnya. Sebabnya kini diingat sampai ia selesai menghindar.
- **Satu tes lama sesekali melewati batas 20 detik.** Tes penyaringan gedung butuh 7 detik bila sendirian dan sampai 34 detik saat tujuh proses tes berebut empat inti; di `master` pun begitu. Loop sinarnya kini memakai array datar, dengan jumlah sinar dan petak yang sama persis, dan Vitest memakai satu proses per inti fisik. Batas waktu dan syaratnya tidak diubah.

Tes baru: `impact.test.ts` (10), `loose.test.ts`, `lamps.test.ts`, dan belokan di simpang kota pada `fleet.test.ts`. Tes orang tertabrak dicoba juga pada kode yang sengaja dirusak, dan gagal seperti seharusnya.

### Performa dibanding `master`

Build `master` dan K11 diukur bergantian dengan `tools/measure-performance.mjs` (sedang, 1080p, 20 detik, laptop dicolok), masing-masing dua kali. Komputer sedang tidak sepi: layanan audio Realtek memakai satu inti penuh dan Chrome pemilik terbuka.

| Suasana | Build | FPS median | P95 | Frame di atas 33 ms |
| --- | --- | --- | --- | --- |
| Siang cerah | `master` | 59,88 | 33,3 dan 33,4 ms | 39 dan 64 |
| Siang cerah | K11 | 59,88 | 33,1 dan 33,4 ms | 23 dan 56 |
| Malam hujan | `master` | 59,88 | 33,4 dan 33,4 ms | 49 dan 48 |
| Malam hujan | K11 | 59,88 | 33,3 dan 33,5 ms | 37 dan 67 |

- Tidak ada perbedaan yang bisa dibedakan dari naik-turunnya pengukuran.
- **P95 16,8 ms dari K7 dan K10 tidak tercapai kali ini, di `master` pun tidak**, dan resolusinya turun sendiri ke 1344 × 756 sampai 1728 × 972. Ulangi saat komputer sepi sebelum memakai angka ini sebagai patokan.
- Pengukuran di atas tidak menabrak apa pun. Diukur tersendiri pada 1280 × 720, waktu simulasi per frame naik dari 2,0 ms menjadi 3,6 ms saat satu orang dan tiga benda jatuh (P95 frame 17,6 ms), dan 5,2 ms saat lima orang jatuh sekaligus (P95 frame 33,3 ms). FPS mediannya tetap 60 di keduanya.
- Unduhan awal 6,18 MB, dibanding 6,16 MB di `master`.

Belum diuji: suara benturan dengan telinga, ponsel fisik, dan browser selain Chrome.

## Kegiatan warga (K15)

Dicoba di browser dengan build produksi pada kualitas sedang, dengan skrip yang mengatur jam, cuaca, dan kamera foto.

| Kejadian | Hasil |
| --- | --- |
| Empat tempat (Tunjungan, Genteng, Kaliasin, Siola) pada pagi, siang, dan malam | Kegiatannya berbeda: pelajar dan pekerja pagi hari, pembeli dan antrean siang hari, lebih sepi malam hari |
| Hujan | Berpayung atau berteduh di emperan |
| Menyeberang, enam tempat pada tiga jam, 3 menit masing-masing | Terjadi di lima tempat. **Di titik Tunjungan tidak ada yang menyeberang selama diukur** |
| Tempat kerja di seluruh peta | 83: 51 juru parkir, 18 pangkalan ojek, 14 satpam |
| Peralihan gerak dari dekat | Sepuluh urutan foto yang tidak terhalang: tidak ada lengan atau badan yang meloncat |

- **Lima menit di tiap tempat dijalankan dengan waktu dipercepat**, bukan ditunggu lima menit sungguhan.
- Ongkos prosesor 13 sampai 17 orang: perilaku 0,1 sampai 0,2 ms per frame (P95 0,4 ms), gerak dan tampilan 0,1 sampai 0,8 ms (P95 1,2 ms). Ongkos di kartu grafis tidak diukur tersendiri.
- Yang ditemukan dari foto dan diperbaiki: payung menutupi wajah, tali ransel menembus dada lalu menempel ke kepala, orang dewasa bercelana merah SD, penyapu beratasan tanpa lengan, dan orang berhenti di aspal sudut jalan.
- `tests/unit/doings.test.ts` (6 tes) memeriksa urusan, pekerja menurut jam dan hujan, rombongan, dan penyeberangan.

Lint, tipe, dan build bersih; tes unit 240 dari 240; tes browser 36 dari 36 di port 3115 dengan 2 worker. Dua putaran sebelumnya masing-masing 35 dari 36, dengan tes gagal yang berbeda karena batas waktu saat komputer penuh. Keduanya lulus tiga kali berturut-turut saat dijalankan sendiri. Sesudah itu hanya pilihan model penyapu di `cast.ts` yang berubah; tes unit diulang penuh, sedangkan dari tes browser hanya `city` dan `foot` (9 dari 9).

### Performa K15 dibanding `master`

Kedua build diukur bergantian (sedang, 1080p, siang cerah, 30 detik):

| Ukuran | `master` | K15 |
| --- | --- | --- |
| FPS median | 56,5 dan 56,5 | 56,5 dan 56,5 |
| P95 | 18,4 dan 18,5 ms | 18,4 dan 18,5 ms |
| Frame di atas 33 ms | 27 dan 31 | 13 dan 25 |
| Segitiga terbanyak | 504 dan 477 ribu | 508 dan 544 ribu |
| Waktu siap | 9,9 dan 11,4 detik | 11,8 dan 12,0 detik |
| Unduhan awal | 6,18 MB | 8,19 MB |
| Unduhan sesudah 30 detik | 10,56 MB | 15,81 MB |

- **Median 60 tidak tercapai di putaran ini, di `master` pun tidak.** Keempat hasilnya persis 17,7 ms per frame, jadi kemungkinan irama layarnya yang membatasi; sebabnya tidak diperiksa. Satu pengukuran K15 yang lebih awal (40 detik) mencapai 59,88 FPS dengan P95 33,3 ms.
- Kecepatan gambar tidak berbeda dari `master`. Harganya ada di unduhan: enam model dan gerakan baru menambah sekitar 5 MB, dan waktu siap bertambah kira-kira satu detik.

Belum diuji: penilaian pemilik atas kegiatan dan geraknya, ponsel fisik, dan reaksi K11 yang dilihat ulang di browser sesudah pemecahan `Pedestrians.ts` (hanya lewat tes unit dan tes browser yang sudah ada).

## Rekaman suara (K7)

Suara lama dan baru dijalankan bersamaan dengan 17 adegan yang sama, lalu keluarannya direkam dan diukur. **Belum ada yang menilai dengan telinga.**

| Adegan | Lama | Baru |
| --- | --- | --- |
| Mobil, 3.000 rpm | −17,5 dB | −19,3 dB |
| Motor, 4.500 rpm | −20,2 dB | −22,8 dB |
| Jalan ramai | −31,6 dB | −33,0 dB |
| Hujan | −29,9 dB | −30,7 dB |
| Langkah kaki | −53,8 dB | −43,4 dB |
| Pintu mobil | −46,0 dB | −33,3 dB |
| Guntur dekat | −39,0 dB | −23,6 dB |
| Guntur jauh | −42,8 dB | −42,1 dB |

- Langkah, pintu, dan guntur dekat sengaja dikeraskan, karena dulu hampir tidak terdengar di atas suara jalan. Puncaknya paling tinggi 0,54 dari 1.
- Sambungan putaran diperiksa: tidak ada lompatan gelombang, dan nada kedua rekaman motor bergeser kurang dari 1%.
- Di build produksi, kedelapan berkas mulai diambil setelah permainan mulai, dan tidak ada galat. Saat suara dibisukan, tidak ada yang diambil.
- Biaya di prosesor 0,156 ms per frame, dibanding 0,144 ms untuk suara lama. FPS-nya sama saat keduanya digilir di satu halaman pada 1280 × 720.
- `tests/unit/audio.test.ts` memeriksa kelengkapan berkas, ukurannya, bisu, dan unduhan yang gagal.
- Tes browser pertama kali dijalankan dengan 3 worker dan gagal di 5 dari 36. Jejaknya mencatat `GL_OUT_OF_MEMORY` dan `ERR_INSUFFICIENT_RESOURCES`: laptop kehabisan memori karena Chrome dan aplikasi lain ikut berjalan. Kelimanya lulus saat diulang, lalu seluruh 36 lulus dengan `--workers=2` di build yang sama, tanpa perubahan pada tes. Pakai `--workers=2` bila aplikasi lain sedang terbuka.
- `npm run perf` (sedang, 1080p, 30 detik, laptop dicolok): 59,88 FPS median dan P95 16,8 ms, siang cerah (2 frame di atas 33 ms) maupun malam hujan (1 frame). Saat laptop memakai baterai, P95 naik menjadi 33 ms dan resolusinya turun sendiri ke 1728 × 972. Ukur hanya saat laptop dicolok.

## Tampilan lebih realistis (K10)

Yang berubah: bayangan seluruh kota dan sudut gelap di antara gedung, awan bervolume, kabut yang mengambil warna langit, warna film, cat mobil berpernis, pantulan kaca, muka toko, noda dinding, warna aspal dan rumput, pengendara motor bertekstur, dan cahaya lampu jalan pada bodi kendaraan.

- Titik kamera yang sama dipotret sebelum dan sesudah: siang, sore, malam, dan malam hujan. Penilaiannya dengan mata. **Kemiripan dengan Surabaya belum dinilai pemilik.**
- Waktu GPU naik sekitar 1 sampai 1,8 ms per frame dibanding versi lama, diukur bergantian di halaman yang sama. Pengukuran itu dilakukan sebelum fasad, pengendara, dan kabut selesai.
- **Sendatan di awal permainan.** Pengukuran malam hujan menemukan tiga frame di atas 33 ms, terlama 83 ms. Lima shader bayangan ternyata selalu disusun ulang sesudah permainan mulai. Setelah diperbaiki, tidak ada shader yang disusun terlambat dalam 14 detik pertama, siang maupun malam hujan.

## Kegiatan warga (K3)

- `tests/unit/activities.test.ts` memeriksa warga yang mengobrol, memotret, membaca pesan, duduk di bangku, dan menunggu bus.
- Di browser, tiap kegiatan dicari dan dipotret dari dekat. Ditemukan dua orang berwajah sama berdiri berdampingan di halte; wajah warga baru kini dipilih dari yang paling jarang terlihat di sekitarnya.
- Hanya model laki-laki yang duduk, karena gerak duduk yang ada baru untuk model itu.

## Berkendara dan ponsel (K5 dan K6)

| Ukuran | Sebelum | Sesudah |
| --- | --- | --- |
| Arah mobil setelah ketukan setir 0,1 detik di 50 km/jam | 3,1° | 2,5° |
| Arah motor setelah ketukan yang sama | 5,2° | 3,3° |
| Menahan belok motor 3 detik di 50 km/jam atau lebih | Melintir | Tidak melintir, kering maupun basah |
| Kendaraan dalam jarak 120 m, siang | 10 | 15,6 |
| Kendaraan yang terlihat kamera, siang | 3,4 | 4,4 |

Jarak rem tidak berubah: 23,9 m untuk mobil dan 25,7 m untuk motor dari 80 km/jam.

Ponsel ditiru dengan layar 844 × 390 berasio 3 dan prosesor yang diperlambat empat kali. Kualitas rendah mencapai 49 FPS median, kualitas sedang 30 FPS. Angka sedang diukur sebelum perbaikan prosesor. **Ini bukan pengganti ponsel sungguhan**, karena kartu grafisnya tetap milik laptop.

- Kunjungan pertama dari ponsel kini mulai di kualitas rendah dengan gambar yang lebih tajam.
- Tombol Mulai Berkendara meminta layar penuh dan mengunci posisi mendatar. Belum dicoba di ponsel fisik; Safari di iPhone tidak mendukungnya dan tetap memakai tampilan biasa.

## Tampilan bergaya GTA VI (K9)

Aturannya di `docs/PANDUAN-TAMPILAN.md`.

- Semua layar dipotret sebelum dan sesudah: halaman awal, pemuatan, berkendara, jeda, pengaturan, Karakter, Garasi, peta, hitung mundur, lomba, dan hasil. Ukurannya 1280 × 720, ditambah emulasi sentuh 844 × 390 dan 640 × 360. Karakter dan Garasi juga diperiksa di malam hujan, sore, dan saat berjalan kaki.
- Pada 640 × 360 sempat ada harga Garasi yang menimpa mobil dan sumber peta yang menindih sakelar. Keduanya sudah diperbaiki dan dijaga oleh tes.
- `tests/e2e/menu.spec.ts` menolak kotak dan huruf besar di menu, memeriksa navigasi panah, memastikan hanya ada satu kanvas saat mencoba karakter, dan memastikan peringatan tetap tampil di Layar bersih.
- `tests/unit/wardrobe.test.ts` memeriksa pilihan yang datang terbalik, pembatalan, dan pelepasan model.

Yang ditemukan saat menguji:

- **Peringatan hilang di Layar bersih** (C2). Checkpoint terlewat, salah arah, dan penolakan tombol F tidak diberitahukan. Pesan bernada `warn` kini tetap tampil.
- **Kursor tetap terkunci saat jeda.** Esc yang ditekan tepat setelah peta ditutup membuat tetikus mati di menu. Satu tes percakapan gagal karenanya. Tes baru gagal di build lama dan lulus sesudah diperbaiki.
- **Pose orang melintir selama jeda** (K2). Putaran kepala ditambahkan ulang tiap frame. Tes unit baru mencatat pergeseran 0,2 radian sebelum perbaikan dan di bawah 0,01 sesudahnya.
- **Tes lalu lintas gagal setelah pukul 22.30.** Jalanan memang dibuat lengang larut malam: 10 kendaraan, dibanding 22 pada siang hari. Jam di tes itu kini dikunci ke siang, dan batas lebih dari 12 kendaraan tetap sama.

Belum diuji: ponsel fisik, browser selain Chrome, dan pembaca layar.

## Karakter dan pakaian (C6)

- Empat tes unit tambahan memeriksa daftar karakter dan klip, pemulihan data yang rusak, akses penyimpanan yang ditolak, variasi warna dan transparansi serta satu titik kulit lengan pemain awal.
- Di build produksi port 3191, `npm run test:e2e -- --workers=2` meluluskan 30 dari 31 tes pada percobaan pertama. Tes baru untuk model yang gagal dimuat menemukan dua elemen `alert`, termasuk pengumuman navigasi Next.js. Setelah pencarian dibatasi ke dialog Karakter, tes tersebut lulus dengan `--workers=1 --last-failed` di build yang sama. Semua tes lama tetap utuh.
- Ketiga tes browser tambahan mencakup pembatalan, pergantian model, material pemain saat berjalan dan setelah muat ulang, kembali ke pakaian asli, layar sentuh dan kegagalan model tersimpan di Kejar Waktu. Saat berkas model diblokir, pemain awal tersedia. Setelah blokir dilepas, tombol Coba lagi berhasil dan kendaraannya tetap hatchback.
- Pemeriksaan visual di Chrome 1280 × 720 memakai motif kotak pada kedelapan model. Tampilan belakang juga diperiksa. Maya dengan motif garis terlihat di jalan setelah turun dari mobil. Menu Karakter (versi sebelum K9) muat tanpa gulir di 1280 × 720 dan emulasi sentuh 640 × 360.
- Pemeriksaan tambahan pada kualitas sedang memakai motor pinjaman. Rani berbaju hijau dan Dimas berbaju merah bergantian di motor yang sama. Helm tetap terpasang lalu dilepas saat turun. Saat penulisan kunci karakter ditolak, Ayu berbaju biru tetap bisa dipakai dan ada pesan bahwa pilihan hanya berlaku untuk sesi tersebut.
- Bentuk pakaian mengikuti model. Warna dan motif diubah di tekstur pemain. Tidak semua kombinasi karakter, pakaian, kendaraan dan gerakan diperiksa satu per satu. Peta dan pipeline tidak berubah.

## Layar bersih dan percakapan (C2 dan C3)

Seluruh 28 tes lulus di build produksi pada port 3191 dengan `npm run test:e2e -- --workers=2`.

- Lima tes browser tambahan memakai `openPlay` atau cuaca tiruan `steady` dan kualitas rendah. Pemeriksaan peta di tabel ringkasan berasal dari K8. Peta dan pipeline tidak diubah.
- Layar bersih diuji dari halaman awal dan menu jeda, sesudah muat ulang, serta ketika dimatikan lagi. Minimap, kecepatan, jam, nama jalan, petunjuk dan FPS hilang. Peta besar, pesanan, hitung mundur dan waktu lomba tetap tersedia.
- Dua tes unit memeriksa dua pilihan berbeda pada sembilan variasi sapaan, balasan, terjemahan dan penyebutan nama jalan.
- Tes browser menempatkan pemain di dekat warga setelah turun. Jawaban pertama dicoba dengan keyboard. Membuka peta atau menjeda tidak menerima jawaban, menjauh menghapus pilihan, dan satu sapaan hanya menerima satu jawaban. Tes jalan kaki lama tetap menguji sapaan yang dibiarkan habis.
- Pada emulasi ponsel 640 × 360, jawaban kedua dipilih dengan jari lain saat tongkat ditahan. Pemain juga membuka peta dan mengulang dari Tunjungan saat Layar bersih aktif.
- Pemeriksaan visual tambahan pada kualitas sedang memakai Chrome 1280 × 720 dan emulasi layar sentuh 640 × 360. Kewajaran bahasa Suroboyoan belum dinilai penutur asli.

## Garasi

Build akhir C1 lulus `npm run test:e2e` dengan `E2E_PORT=3191` (3 worker) dan `npm run test:e2e -- --workers=2` di port bawaan 3100. Pada percobaan awal, tes jalan kaki mendapati mobil terhalang tiang dan motor parkir setelah dipanggil. Pencarian kini menyisakan 4 m di depan kendaraan. Tes yang sama lulus di kedua port tanpa diubah.

Angka di atas berasal dari C1 sendiri, dengan peta `2026.12.23-2`. Setelah digabung dengan K1, semua tes dijalankan lagi pada peta `2026.12.23-3`.

- Tes unit memeriksa pendapatan lama, tip, harga saat dibeli, saldo kurang, transaksi berulang, penyimpanan rusak atau diblokir, dan perbedaan kendaraan milik pemain dengan pinjaman.
- Uji tempat parkir memakai graf Tunjungan dengan rintangan buatan. Lokasi yang berisi orang, kendaraan atau tiang di jalur keluar dilewati. Area yang belum siap ditolak.
- Di Chrome, tes keyboard membeli cat dan memeriksa material model sebelum dan sesudah mengganti warna. Motor didatangkan dua kali untuk memeriksa bahwa hanya satu unit yang muncul. Tes menempatkan pemain di sisi motor, kemudian memakai F dan W untuk naik dan melaju. Sesudah muat ulang, saldo, cat, kepemilikan dan pengantaran diperiksa lagi.
- Tes sentuh pada 640 × 360 membeli dan memanggil pikap serta MPV. Pemeriksaan visual juga dilakukan pada 844 × 390 dan 1280 × 720. Ketiganya memakai emulasi atau viewport desktop.
- Bila model motor gagal dimuat, pembelian motor ditolak dan MPV tetap tersedia. Di Kejar Waktu, Garasi tersembunyi dan kendaraan tetap hatchback meskipun cat dan motor sudah dibeli.

## Peta

Angka di bawah dihitung oleh `npm run map:validate`. Hasil lengkapnya di `docs/map-validation.json`.

| Pemeriksaan | Hasil | Kriteria |
| --- | --- | --- |
| Konversi koordinat pergi-pulang, 2.000 titik | 2 × 10⁻⁹ m | < 0,1 m |
| Ruas 100 m menjadi unit | selisih 0,0055 | < 0,05 |
| Posisi simpang dibanding OSM, terbesar | 0,0067 m | < 0,02 m |
| Panjang jaringan dibanding geodesik | 0,0057 % | < 0,1 % |
| Panjang rute Hafal Surabaya | 3.323,4 m, geodesik 3.323,2 m | < 0,2 % |
| Arah satu jalur yang tidak sesuai OSM | 0 | 0 |
| Pelanggaran arah atau larangan belok di rute | 0 | 0 |
| Celah atau tumpang tindih permukaan | 0,0 % | < 0,5 % |
| Beda lebar aspal di 107 sambungan chunk | 0,0 m | < 0,05 m |
| Gedung yang memotong jalur mobil | 0 | 0 |
| Pohon, lampu, papan, perabot, atau kendaraan parkir di atas aspal | 0 | 0 |
| Perabot jalan di dalam gedung | 0 | 0 |
| Pagar yang melintang di jalan atau menembus gedung | 0 | 0 |
| Garis henti lampu merah di luar aspal | 0 | 0 |
| Tempat misi lebih dari 120 m dari ruas jalannya | 0 | 0 |

### Akurasi absolut

**Akurasi absolut belum terverifikasi.** Belum ada titik cek independen, jadi jumlah titik, median, dan P95 belum bisa dilaporkan. Tabel di atas hanya membuktikan bahwa hasil di game setia pada OSM, bukan bahwa OSM setia pada lapangan. Sasaran P95 maksimal 2 m masih berupa target.

## Berkendara

Diukur lewat fisika yang sama dengan game, tanpa grafis.

| Ukuran | Hasil |
| --- | --- |
| 0 sampai 100 km/jam | 7,8 detik |
| Kecepatan puncak | 178 km/jam |
| Jarak rem 60 ke 0 km/jam | 13,6 m |
| Kecepatan mundur | 34 km/jam |
| Percepatan samping di 60 km/jam | 0,81 g |

Pengemudi otomatis menyelesaikan rute 3,3 km di peta asli dalam 3:58. Mobil melintasi 13 chunk tanpa benturan, dan tinggi sasisnya hanya berubah kurang dari 1 mm sepanjang rute, jadi tidak ada sambungan jalan yang menyandung. Pengemudi ini hanya menekan pedal dan setir, sama seperti pemain.

## Tes browser

C0 diuji dengan server dari worktree Codex. Semua 19 tes lulus di port bawaan 3100, lalu lulus lagi dengan `E2E_PORT=3191`.

Diuji di atas production build:

- halaman awal sampai mobil berjalan, tanpa error konsol atau berkas yang hilang
- muat ulang langsung di `/play`
- jeda tanpa lompatan posisi, peta besar, kamera, dan pelepasan tombol saat jendela kehilangan fokus
- mobil terbalik kembali ke jalan, dan pagar batas menahan mobil yang melaju 79 km/jam
- hitung mundur, finis, rekor dan ghost yang bertahan setelah muat ulang, serta selisih waktu
- R mengulang percobaan di Kejar Waktu
- pesan dan tombol coba lagi saat peta gagal dimuat, serta pesan tanpa WebGL 2
- pengaturan bertahan setelah muat ulang
- gas dan setir sentuh yang ditekan bersamaan
- turun dari mobil, berlari, menyapa warga, mendatangkan mobil, dan naik lagi
- petunjuk tombol hilang setelah dipakai, dan tidak ada tombol tetap di layar desktop
- F ditolak dengan penjelasan di Kejar Waktu
- tongkat jalan dan geser kamera dengan dua jari, tombol lain yang ditekan sambil menahan tongkat, lalu tombol jeda
- kendaraan warga muncul dan bergerak
- meminjam motor yang terparkir, mengendarainya, lalu turun
- jam sesuai WIB, cuaca dari laporan, pilihan waktu dan cuaca sendiri, serta permainan yang tetap jalan saat layanan cuaca rusak
- satu pesanan makanan dari menerima sampai dibayar dan tercatat di menu jeda

Laporan cuaca di tes ini tiruan supaya hasilnya tidak bergantung pada cuaca hari itu.

Balasan cuaca yang bisa diurai tetapi tidak lengkap, misalnya `{}`, dulu menghitamkan dunia 3D. Sekarang diabaikan: tes unit mencoba sembilan bentuk laporan rusak, dan hasil `{}` sudah dibandingkan di Chrome sebelum dan sesudah perbaikan.

Untuk mempersingkat tes finis, simulasi dijalankan 24 langkah per frame. Setiap langkah tetap 1/60 detik.

## Jalan kaki dan warga

Diperiksa di peta asli dengan fisika yang sama seperti game (`tests/unit/people.test.ts`):

- telapak tetap dalam 3 cm dari permukaan saat diam, berlari, naik kerb, dan mendarat
- tembok gedung dan badan mobil tidak bisa ditembus, dan mobil tidak terdorong
- turun lewat pintu kanan, memutari mobil dari sisi kiri lalu naik, dan menunggu mobil berhenti dahulu bila sedang melaju
- semua ruas jalan inti sepanjang 20 m atau lebih yang bertrotoar bisa memunculkan warga
- warga berada di trotoar pada minimal 86 % sampel selama satu menit di tiga lokasi; sisanya mulut gang dan jalan masuk
- warga menghindari mobil 50 km/jam yang datang lurus dan tidak pernah berada di dalam badan mobil

- penjual dan pembeli tinggal di tempatnya, hanya di dekat gerobak dan tenda, dan tetap bisa disapa

Posisi duduk, langkah, dan arah wajah delapan karakter diperiksa lewat tangkapan layar.

### Gerak orang (K2)

Pergeseran terbesar telapak yang seharusnya diam, diukur oleh `tests/unit/footing.test.ts` dengan rangka dan klip asli:

| Gerakan | Sebelum | Sesudah |
| --- | --- | --- |
| Mulai jalan | 63 cm | 4 cm |
| Berhenti dari jalan | 103 cm | 6 cm |
| Berhenti dari lari | 81 cm | 2 cm |
| Berbalik lalu jalan | 83 cm | 10 cm |
| Lari lalu berbalik arah | 85 cm | 8 cm |
| Berputar di tempat | 94 cm | 3 cm |
| Naik trotoar | 273 cm | 13 cm |

Telapak yang masuk ke dalam trotoar turun dari 10,4 cm menjadi 0,5 cm. Angkanya dari simulasi tanpa grafis; luwes atau tidaknya gerak itu belum dinilai pemain.

## Detail kota (K8)

Dua belas titik tetap di peta dipotret sebelum dan sesudah pada siang hari, lalu sebagian diulang pada sore, malam, malam hujan, dan hujan petir. Penilaiannya dengan mata, tanpa membandingkan dengan foto lapangan titik demi titik.

- Pelataran, pagar, dan isi halaman tidak ada yang berada di aspal atau di dalam gedung (validasi peta).
- Letak pagar, pohon, dan barang di halaman adalah aturan dan acakan, **bukan** keadaan sebenarnya di alamat itu.

## Lalu lintas, kendaraan, dan narik

Diperiksa di peta asli dengan fisika yang sama seperti game (`traffic`, `fleet`, `jobs`, dan `environment` di `tests/unit`):

- kendaraan warga mengalir, berhenti di lampu merah, menaati arah dan larangan belok, dan tidak saling menembus
- tidak pernah ada dua fase hijau bersamaan, dan selalu ada jeda kuning
- keenam jenis kendaraan berdiri di tinggi yang benar, mencapai laju puncak yang wajar, dan tidak terguling saat setir penuh di 60 km/jam
- jalan basah memperpanjang jarak henti
- rute narik ditemukan untuk semua pasangan sampel dan tidak pernah melawan arus
- jam terbit dan terbenam untuk 23 Desember 2026 cocok dengan Open-Meteo

## Fasad khas Tunjungan

Diperiksa oleh `tests/unit/facades.test.ts` terhadap peta dan model yang dikirim ke pemain:

- setiap fasad di peta punya tepat satu model, dan tidak ada model yang tersisa
- semua titik model berada di atas denah OSM-nya, dengan kelonggaran 2,2 m untuk atap dan lis (16 m untuk Monumen Pers karena ikut menggambar gedung tetangganya)
- tidak ada bagian di bawah 4,5 m yang berada di atas badan jalan. Tes ini menemukan kanopi yang menjorok 35 cm dan sulur jembatan setinggi 4,29 m; keduanya sudah diperbaiki
- mobil bisa lewat di bawah jembatan taman, dan dinding gedungnya tetap tidak bisa ditembus
- gedung yang tertutup tidak digambar, tetapi bayangannya tetap ada bila dekat

Kemiripannya dinilai dengan mata: tangkapan layar game disandingkan dengan foto rujukan, siang, sore, dan malam. Ukuran seperti tinggi lantai dan lebar petak adalah taksiran dari foto, **belum diukur di lapangan**.

## Hanya menggambar yang terlihat

Kota dibagi menjadi petak 64 m. Tiap frame, petak, pohon, lampu, kendaraan, dan warga yang di luar layar atau tertutup gedung dilewati.

| Pemeriksaan | Hasil |
| --- | --- |
| Petak gedung di bidang pandang, 24 posisi kamera | 4.436, yang digambar 486 |
| Tembok terlihat yang hilang, 2.150 sinar uji | 0 |
| Beda gambar dengan dan tanpa penyaringan, 12 pasang di sore dan malam hujan | Terbesar 1 dari 921.600 piksel |
| Segitiga per frame, kualitas sedang | Turun 37 sampai 52 % |
| Waktu GPU per frame, rata-rata 6 titik, kualitas sedang siang | 7,5 ms menjadi 6,9 ms |

Tabel di atas diukur sebelum fasad khas ditambahkan. Sesudahnya, 32 pasang gambar di Jalan Tunjungan (siang dan malam, kualitas sedang) dibandingkan lagi dengan dan tanpa penyaringan: tidak ada piksel yang berbeda jelas (ambang 24 dari 255).

Celah di antara gedung yang lebih sempit dari sekitar 4 piksel bisa luput.

## Performa

### Sesudah K10

Cara dan komputernya sama dengan K9 di bawah. Resolusi kanvas tetap penuh, 1920 × 1080, sampai akhir pengukuran.

| Ukuran | Siang cerah | Malam hujan |
| --- | --- | --- |
| FPS median | 59,88 | 59,88 |
| Waktu frame P95 | 16,8 ms | 16,8 ms |
| Waktu frame P99 | 16,9 ms | 16,9 ms |
| Frame terburuk | 17,1 ms | 49,9 ms |
| Frame di atas 33 ms | 0 | 1 |

Masing-masing 40 detik. Unduhan awal 6,15 MB. Siap dikendarai dalam 6,8 detik, lebih lama daripada 5,5 detik di K9; penyebabnya belum dipastikan.

### Sesudah K9

Chrome 159 headless di Intel Iris Xe melalui Direct3D 11, 1920 × 1080, kualitas sedang, siang cerah, Jelajah Bebas selama 60 detik. Tidak ada tes atau render lain yang berjalan.

| Ukuran | Berkendara | Menu Karakter | Menu Garasi |
| --- | --- | --- | --- |
| FPS median | 59,88 | 59,9 | 60,2 |
| Waktu frame P95 | 16,8 ms | 18,6 ms | 18,6 ms |
| Frame terburuk | 17,1 ms | 21,0 ms | 19,5 ms |
| Frame di atas 33 ms | 0 | 0 | 0 |

Berkendara diukur dengan `npm run perf -- --quality medium --seconds 60` sejauh 1.151 m. Siap dikendarai dalam 5,5 detik, unduhan awal 6,14 MB. Kedua menu diukur 8 detik dengan skrip terpisah. Sesudah pengukuran ini hanya gradasi sorotan di halaman awal yang berubah.

Saat ditinjau, C2 dan C3 (`170c3bb`) diukur ulang 60 detik dengan cara yang sama: 59,88 FPS median, P95 16,8 ms, dan tidak ada frame di atas 33 ms, baik di tampilan biasa maupun Layar bersih.

### Sesudah C6

Chrome 159 headless di Intel Iris Xe melalui Direct3D 11. Jelajah Bebas, kualitas sedang, 1920 × 1080, siang cerah. Dua perjalanan terpisah masing-masing 65 detik, sekitar 1,26 km tanpa pemindahan posisi oleh alat ukur di sepanjang perjalanan.

| Ukuran | Bayu, pakaian asli | Ayu, motif kotak |
| --- | --- | --- |
| FPS median | 59,88 | 59,88 |
| Waktu frame P95 | 16,8 ms | 16,8 ms |
| Frame di atas 33 ms | 1 | 3 |
| Frame terburuk | 33,4 ms | 66,6 ms |
| Siap dikendarai | 5,82 detik | 7,03 detik |
| Unduhan awal | 5,99 MB | 6,03 MB |

Pengukuran awal memakai `npm run perf -- --url http://localhost:3191 --quality medium --seconds 65`. Pengukuran kedua memakai salinan skrip di memori dengan pilihan `f2` dan `check` di penyimpanan lokal. Sebelum mengukur, skrip memeriksa bahwa satu model dengan tekstur pakaian hasil pewarnaan memakai peta normal `f2`. Alat ukur di repo tidak berubah. Angka ini mengukur berkendara setelah pemuatan. Biaya membuka pratinjau dan mengganti pakaian saat jeda tidak diukur. Satu perjalanan per pilihan dengan lalu lintas acak belum cukup untuk menjelaskan perbedaan waktu siap atau sendatan.

### Sesudah C2 dan C3

Jelajah Bebas siang cerah, Chrome 159 headless, Intel Iris Xe melalui Direct3D 11, 1920 × 1080. Pengukuran terpisah dari tes browser, masing-masing 65 detik. Pengemudi otomatis menempuh sekitar 1,26 km tanpa pemindahan posisi.

| Ukuran | Tampilan biasa | Layar bersih |
| --- | --- | --- |
| FPS median | 59,88 | 59,88 |
| Waktu frame P95 | 16,9 ms | 16,9 ms |
| Frame di atas 33 ms | 13 | 9 |
| Frame terburuk | 83,2 ms | 166,5 ms |
| Siap dikendarai | 5,71 detik | 5,99 detik |

Tampilan biasa diuji dengan `npm run perf -- --url http://localhost:3191 --quality medium --seconds 65`. Untuk pengukuran kedua, salinan skrip di memori mengatur `cleanScreen: true` dan memeriksa bahwa minimap tidak ada sebelum mulai mengukur. Berkas alat ukur tidak diubah. Satu percobaan per kondisi dengan lalu lintas acak belum cukup untuk menyimpulkan penyebab sendatan. Keduanya mengukur perjalanan, tanpa percakapan aktif.

### Sesudah detail kota (K8)

| | Rendah, siang | Sedang, siang | Sedang, malam hujan | Tinggi, malam hujan |
| --- | --- | --- | --- | --- |
| FPS median (sasaran 60) | 59,9 | 59,9 | 59,9 | 59,9 |
| Waktu frame P95 | 16,8 ms | 16,8 ms | 16,8 ms | 16,8 ms |
| Frame terburuk | 49,8 ms | 33,5 ms | 50,0 ms | 49,9 ms |
| Frame di atas 33 ms | 1 | 3 | 4 | 7 |
| Draw call, terbanyak | 208 | 316 | 321 | 403 |
| Segitiga, terbanyak | 258 ribu | 445 ribu | 435 ribu | 545 ribu |
| Kendaraan di sekitar pemain, terbanyak | 41 | 63 | 60 | 122 |
| Unduhan sampai bisa menyetir (sasaran ≤ 15 MB) | 5,9 MB | 6,0 MB | 6,0 MB | 6,4 MB |
| Unduhan selama pengukuran | 10,2 MB | 10,4 MB | 10,4 MB | 10,8 MB |
| Waktu sampai bisa menyetir, server lokal | 5,8 dtk | 6,8 dtk | 7,0 dtk | 6,7 dtk |

Dibanding `master`, segitiga terbanyak bertambah sepertiga sampai separuh dan unduhan sampai bisa menyetir bertambah 0,2 sampai 0,5 MB. FPS median tidak berubah, tetapi frame yang tersendat sedikit lebih banyak: 1 sampai 7 frame di atas 33 ms per 32 detik.

Detail ini sempat menaikkan waktu siap dari sekitar 6 menjadi 9,5 detik. Penyebabnya kompilasi shader yang ditunggu satu per satu (3,9 detik) dan tekstur yang digambar di thread utama (1,2 detik). Sesudah kompilasi dibuat bersamaan dan tekstur dipindah ke Web Worker, waktunya 5,8 sampai 7,0 detik, sedikit lebih lama daripada `master` (5,4 sampai 6,4 detik).

### Sesudah K1 dan C1 digabung

Versi sebelum dan sesudah penggabungan diukur bergantian, masing-masing dua kali 20 detik, pada kualitas tinggi malam hujan:

| | Sebelum | Sesudah |
| --- | --- | --- |
| FPS median | 59,9 dan 59,9 | 59,9 dan 59,9 |
| Waktu frame P95 | 16,8 dan 16,8 ms | 16,8 dan 16,8 ms |
| Frame di atas 33 ms | 0 dan 2 | 2 dan 0 |
| Siap dikendarai | 8,0 dan 9,9 dtk | 7,6 dan 7,8 dtk |

Penggabungan tidak menambah beban yang terukur. Kualitas sedang siang selama 32 detik: median 59,9 FPS, P95 16,8 ms, dua frame di atas 33 ms, unduhan awal 5,5 MB. Saat itu Chrome lain di komputer sedang dipakai, jadi waktu siapnya lebih lama daripada di tabel berikut. Pada satu pengukuran ketika bebannya lebih berat, P95 naik menjadi 33 ms walaupun mediannya tetap 59,9.

### C1 sendiri, sebelum digabung

`npm run perf -- --url http://localhost:3191 --quality medium --seconds 65` berjalan terpisah dari tes browser. Chrome 159 headless dengan Intel Iris Xe melalui Direct3D 11, 1920 × 1080, Jelajah Bebas siang cerah. Pengemudi otomatis menempuh 1.263 m dengan hatchback bawaan tanpa pemindahan posisi. Tidak ada pembelian yang disiapkan untuk pengukuran ini.

| Ukuran | Hasil |
| --- | --- |
| FPS median | 59,88 (60 bila dibulatkan) |
| Waktu frame P95 | 16,9 ms |
| Frame terburuk | 33,4 ms, tiga frame di atas 33 ms |
| Unduhan awal dan total | 4,28 MB dan 7,17 MB |
| Siap dikendarai | 5,97 detik |
| Kendaraan terbanyak | 65 |

### K1 sendiri, sebelum digabung

| | Rendah, siang | Sedang, siang | Sedang, malam hujan | Tinggi, malam hujan |
| --- | --- | --- | --- | --- |
| FPS median (sasaran 60) | 59,9 | 59,9 | 59,9 | 59,9 |
| Waktu frame P95 | 16,8 ms | 16,9 ms | 16,9 ms | 16,8 ms |
| Frame terburuk | 17,1 ms | 17,1 ms | 33,4 ms | 17,1 ms |
| Draw call, terbanyak | 199 | 302 | 309 | 393 |
| Segitiga, terbanyak | 169 ribu | 325 ribu | 312 ribu | 355 ribu |
| Kendaraan di sekitar pemain, terbanyak | 40 | 61 | 59 | 93 |
| Unduhan sampai bisa menyetir (sasaran ≤ 15 MB) | 5,7 MB | 5,5 MB | 5,5 MB | 5,9 MB |
| Unduhan selama pengukuran | 8,1 MB | 8,2 MB | 8,2 MB | 8,6 MB |
| Waktu sampai bisa menyetir, server lokal | 5,4 dtk | 6,2 dtk | 6,4 dtk | 6,2 dtk |

Dibanding sebelum ada fasad khas, unduhan awal bertambah sekitar 1,2 MB dan segitiga terbanyak bertambah sampai sepertiga. FPS median tidak berubah.

Kondisi pengukuran:

- Intel Core i5-1135G7, Intel Iris Xe, RAM 16 GB, Windows 11
- Chrome 159, headless tetapi memakai GPU lewat ANGLE Direct3D 11
- 1920 × 1080, skala piksel 1
- production build lokal, cache kosong
- Jelajah Bebas dengan lalu lintas dan warga, 32 detik per kolom, sekitar 0,5 sampai 0,6 km dengan pengemudi otomatis
- diukur setelah warga dan semua kendaraan selesai dimuat

Yang perlu diperhatikan:

- FPS terkunci pada 60 Hz. Waktu GPU di bagian sebelumnya lebih tepat untuk menilai sisa tenaga.
- Mode headless tidak menampilkan gambar ke layar. Di jendela biasa hasilnya bisa sedikit berbeda.
- Kualitas tinggi memakai skala piksel sampai 1,75. Pada layar beresolusi tinggi bebannya lebih berat daripada hasil di tabel.
- Waktu muat diukur dari server di komputer yang sama. Lewat internet akan lebih lama.

## Belum diuji

- **Kemiripan kampung K13 oleh pemilik atau warga kampung.** Letak rumah pengisi, isi gang, dan watak kampung adalah taksiran.
- **Kemiripan suasana oleh orang Surabaya.** Detail K8 dibuat dari ciri umum kota, belum dinilai warga atau pemilik.
- **Kemiripan fasad oleh orang yang mengenal Tunjungan.** Baru dibandingkan dengan foto. Beberapa foto berumur bertahun-tahun, jadi warna atau papan nama hari ini bisa berbeda.
- **Ponsel dan tablet fisik.** Kontrol sentuh hanya diuji lewat emulasi Chrome. Sasaran 30 FPS di ponsel belum diukur.
- **Firefox, Safari, dan Edge.**
- **Tampilan K10 di kartu grafis lain.** Semua pengukuran dan gambar berasal dari satu laptop dengan Intel Iris Xe.
- **Suara.** Keras lembut dan sambungannya sudah diukur, tetapi mutunya belum dinilai dengan telinga.
- **Harga Garasi.** Belum diuji dengan pemain. Saldo awal tes browser disiapkan di penyimpanan lokal.
- **Rasa narik dan kepadatan lalu lintas.** Ongkos, batas waktu, dan jumlah kendaraan adalah perkiraan awal.
- **Rasa kemudi dan jalan kaki oleh pemain.** Angka fisika wajar, tetapi enak atau tidaknya perlu dicoba langsung.
- **Bahasa Suroboyoan.** Kalimat warga belum diperiksa penutur asli.
- **Deployment.** Game belum pernah dijalankan di Vercel atau server publik.
