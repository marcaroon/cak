import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: false, // Mount ganda di mode dev membuat dua world fisika.
  poweredByHeader: false,
  // Worktree berada di dalam folder utama, jadi Next bisa salah memilih folder induknya.
  turbopack: { root: __dirname },
  async headers() {
    return [
      {
        // Folder peta memuat nomor versi, jadi isinya tidak pernah berubah.
        source: "/maps/:map/:version/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      { source: "/maps/:map/latest.json", headers: [{ key: "Cache-Control", value: "public, max-age=60, must-revalidate" }] },
    ];
  },
};

export default config;
