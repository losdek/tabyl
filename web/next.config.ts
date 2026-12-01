import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "sharp"],
  poweredByHeader: false,
  devIndicators: false,
  experimental: {
    // Inline the Tailwind stylesheet to save a round trip on slow mobile networks.
    inlineCss: true,
    // The cached build reused stale output from the Tailwind loader after CSS edits.
    turbopackFileSystemCacheForBuild: false,
  },
  images: { unoptimized: true }, // photos are pre-sized by our own pipeline
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
