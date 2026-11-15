import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The yt-dlp + ffmpeg binaries are executed from disk at runtime, so they must
  // be traced into the serverless function bundle instead of being dropped.
  outputFileTracingIncludes: {
    "/api/**": ["./bin/**", "./node_modules/ffmpeg-static/**"],
    "/api/*": ["./bin/**", "./node_modules/ffmpeg-static/**"],
  },
  serverExternalPackages: ["ffmpeg-static"],
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
};

export default nextConfig;
