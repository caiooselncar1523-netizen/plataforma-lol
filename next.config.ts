import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  trailingSlash: true,
  allowedDevOrigins: ["localhost", "127.0.0.1", "26.134.69.73"],
};

export default nextConfig;
