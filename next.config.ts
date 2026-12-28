import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: {
    ignoreDuringBuilds: false,
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/api/mcp",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, DELETE, OPTIONS" },
          {
            key: "Access-Control-Allow-Headers",
            value:
              "Content-Type, Authorization, X-Room-Id, X-Agent-Name, X-Agent-Role, Mcp-Session-Id, Accept",
          },
          { key: "Access-Control-Expose-Headers", value: "Mcp-Session-Id, X-Takebay-Room, X-Takebay-Rev" },
        ],
      },
      {
        source: "/api/rooms/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type, Authorization, X-Write-Token, X-Agent-Name",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
