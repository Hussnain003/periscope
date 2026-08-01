import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright-core"],
  outputFileTracingIncludes: {
    "/**": ["./node_modules/playwright-core/browsers.json"],
  },
};

export default nextConfig;
