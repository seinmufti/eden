import type { NextConfig } from "next";

// Stroll lives at the top of stroll.chat. To serve it under a path of another site
// instead, set STROLL_BASE_PATH (like "/stroll") and change the cron path in vercel.json.
const BASE_PATH = process.env.STROLL_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // Lets phones on the same Wi-Fi open the development server.
  allowedDevOrigins: ["192.168.*.*"],
  // The browser tests build elsewhere, so they can run beside `npm run dev:local`.
  distDir: process.env.DIST_DIR || ".next",
  // For the addresses Next.js doesn't prefix itself: fetch calls and cookies.
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
  async redirects() {
    if (BASE_PATH) {
      return [
        { source: "/", destination: BASE_PATH, permanent: false, basePath: false as const },
        { source: "/eden/:path*", destination: `${BASE_PATH}/:path*`, permanent: false, basePath: false as const },
      ];
    }
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.stroll.chat" }],
        destination: "https://stroll.chat/:path*",
        permanent: false,
      },
      // Links from when it was nordlyssolutions.com/stroll, and /eden before that.
      // The Nordlys site still passes both paths here.
      { source: "/:old(stroll|eden)/:path*", destination: "https://stroll.chat/:path*", permanent: false },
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
