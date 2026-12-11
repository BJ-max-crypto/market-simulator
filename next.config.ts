import type { NextConfig } from "next";
import { SAPIAN_APP_BASE_PATH, SAPIAN_MARKETING_URL } from "./src/lib/sapian-auth";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  basePath: SAPIAN_APP_BASE_PATH,
  env: {
    NEXT_PUBLIC_BASE_PATH: SAPIAN_APP_BASE_PATH,
  },
  async redirects() {
    return [
      {
        source: "/",
        has: [{ type: "host", value: "simulate.sapian.io" }],
        destination: SAPIAN_MARKETING_URL,
        permanent: false,
        basePath: false,
      },
      {
        source: "/",
        destination: SAPIAN_APP_BASE_PATH,
        permanent: false,
        basePath: false,
      },
    ];
  },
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
