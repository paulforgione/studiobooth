import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    root: path.resolve(__dirname),
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Request high-accuracy Client Hints for OS detection on Chromium browsers
          { key: "Accept-CH", value: "Sec-CH-UA-Platform, Sec-CH-UA-Mobile" },
          { key: "Vary", value: "User-Agent, Sec-CH-UA-Platform, Sec-CH-UA-Mobile" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
