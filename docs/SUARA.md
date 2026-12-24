# Rekaman suara (K7)

Dicari dan diunduh pada 24 Desember 2026 atas izin pemilik. Berkas sumbernya di `tools/audio/source` (diabaikan Git), dan hasil olahannya di `public/audio`.

Semuanya berlisensi CC0 menurut halaman sumbernya: boleh dipakai dan diubah, tanpa kewajiban mencantumkan nama. Nama pembuatnya tetap ditulis di `docs/CREDITS.md` dan halaman `/kredit`.

| Untuk | Berkas | Pembuat dan sumber | Ukuran |
| --- | --- | --- | --- |
| Suasana kampus dan permukiman | `395780_4577213-hq.mp3` | bagustris, [suasana kampus ITS, Surabaya](https://freesound.org/s/395780/) | 1,09 MB |
| Suasana jalan besar | `611054_10094482-hq.mp3` | Kang_Alpin, [perempatan Salemba, Jakarta](https://freesound.org/s/611054/) | 1,20 MB |
| Mesin mobil dari dalam kabin | `556692_5620304-hq.mp3` | NachtmahrTV, [Car Engine interior](https://freesound.org/s/556692/) | 1,13 MB |
| Mesin motor kecil | `773004_16625906-hq.mp3` | jonatantevaniemi, [Honda Monkey 50cc](https://freesound.org/s/773004/) | 0,13 MB |
| Motor lewat | `509522_1665834-hq.mp3` | nickpursehouse, [Scooter drive by](https://freesound.org/s/509522/) | 0,27 MB |
| Hujan | `amb_rain_loop_1.ogg` | Kresiek The Furry, [AMB Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1) | 1,59 MB |
| Guntur | `124548_1038806-hq.mp3` | unfa, [Close Thunder 1](https://freesound.org/s/124548/) | 1,14 MB |
| Pintu mobil | `door_opening.wav`, `door_closing.wav` | looneybits, [Car_door_SFX](https://opengameart.org/content/cardoorsfx) | 0,30 MB |
| Langkah kaki | `01-footstep_0.ogg`, `02-footstep.ogg` sampai `06-footstep.ogg` | GboxMikeFozzy, [Footsteps](https://opengameart.org/content/footsteps-0) | 0,07 MB |

Jumlahnya 6,9 MB. Yang masuk ke game 0,9 MB, setelah dipotong menjadi putaran pendek.

## Mengolah ulang

```powershell
python tools/audio/build.py
```

Perlu NumPy dan ffmpeg. Skrip ini menulis `public/audio` dan `src/game/audio/clips.json`. Jangan mengubah keduanya dengan tangan.

## Yang ditemukan saat mengukur

- **Kampus ITS** berisi kicau burung di 5 sampai 7 kHz. Dengung jalannya disaring, tinggal burungnya.
- **Kabin mobil** hanya gemuruh tanpa nada, jadi tidak bisa mengikuti putaran mesin. Dipakai sebagai lapisan di bawah mesin buatan kode.
- **Honda Monkey** meletup 24 kali per detik (sekitar 2.900 rpm), dan **motor lewat** 74,7 kali. Keduanya bergantian menurut putaran mesin, supaya nadanya tidak ditarik terlalu jauh.

## Batasnya

- Berkas Freesound adalah versi dengar 128 kbps. Berkas aslinya lebih jernih tetapi perlu akun Freesound milik pemilik.
- Belum ditemukan rekaman CC0 untuk klakson telolet, pedagang keliling, atau percakapan Suroboyoan. Bagian itu tetap memakai suara buatan kode.
