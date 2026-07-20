import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Smaller Docker images via `output: "standalone"`
  output: "standalone",
  // Monorepo: include files outside apps/dashboard in the trace
  outputFileTracingRoot: path.join(__dirname, "../.."),
};

export default nextConfig;
