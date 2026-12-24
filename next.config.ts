import type { NextConfig } from "next";

// Deployed, Eden lives at nordlyssolutions.com/eden: the Nordlys site passes that
// path to this app. Locally it stays at the root. Set EDEN_BASE_PATH to override.
const BASE_PATH = process.env.EDEN_BASE_PATH ?? (process.env.VERCEL ? "/eden" : "");

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // For the addresses Next.js doesn't prefix itself: fetch calls and cookies.
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
  async redirects() {
    if (!BASE_PATH) return [];
    return [
      // The deployment's own bare address opens the app too.
      { source: "/", destination: BASE_PATH, permanent: false, basePath: false as const },
      // The app was called Stroll for a moment, and lived there.
      { source: "/stroll", destination: BASE_PATH, permanent: false, basePath: false as const },
      { source: "/stroll/:path*", destination: `${BASE_PATH}/:path*`, permanent: false, basePath: false as const },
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
