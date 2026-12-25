import type { NextConfig } from "next";

// Deployed, Stroll lives at nordlyssolutions.com/stroll: the Nordlys site passes that
// path to this app. Locally it stays at the root. To move it to an address of its
// own, set STROLL_BASE_PATH to nothing and change the cron path in vercel.json.
const BASE_PATH = process.env.STROLL_BASE_PATH ?? (process.env.VERCEL ? "/stroll" : "");

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // The browser tests build elsewhere, so they can run beside `npm run dev:local`.
  distDir: process.env.DIST_DIR || ".next",
  // For the addresses Next.js doesn't prefix itself: fetch calls and cookies.
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
  async redirects() {
    if (!BASE_PATH) return [];
    return [
      // The deployment's own bare address opens the app too.
      { source: "/", destination: BASE_PATH, permanent: false, basePath: false as const },
      // Links from when the app had another name.
      { source: "/eden", destination: BASE_PATH, permanent: false, basePath: false as const },
      { source: "/eden/:path*", destination: `${BASE_PATH}/:path*`, permanent: false, basePath: false as const },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
        ],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
