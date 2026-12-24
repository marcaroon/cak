# Surabaya Drive

Proyek ini dikerjakan oleh Claude dan Codex, masing-masing di worktree dan cabang sendiri. Sebelum mengubah kode, baca `docs/HANDOFF.md` untuk keadaan terakhir dan `docs/PEMBAGIAN-TUGAS.md` untuk papan tugas, batas berkas, dan syarat selesai.

- Berkomunikasi dengan pemilik dalam bahasa Indonesia. Nama di kode berbahasa Inggris, komentar berbahasa Indonesia.
- Jangan push, publikasi, deployment, membeli layanan, atau mengunduh aset tanpa izin pemilik.
- Jangan memperluas peta, dan jangan menghapus atau melonggarkan tes supaya lulus.
- Setiap peningkatan kota, kendaraan, orang, atau permainan dicatat di `tools/map/expansion`, supaya otomatis menjadi daftar kerja saat peta diperluas (`npm run map:todo`, hasilnya `docs/PERLUASAN-PETA.md`).
- Tampilan mengikuti `docs/PANDUAN-TAMPILAN.md`: gaya GTA VI, kecil, tanpa kotak, dan di pinggir, termasuk semua menu. Wajib dibaca sebelum membuat atau mengubah menu, HUD, atau tulisan di layar.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
