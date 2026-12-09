import type { NextConfig } from "next";

const config: NextConfig = {
  async headers() {
    return [{
      source: "/claim",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }];
  },
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default config;
