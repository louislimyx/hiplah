import type { NextConfig } from "next";

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: https://tiles.openfreemap.org",
  "media-src 'self' https: blob:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: https://tiles.openfreemap.org https://router.project-osrm.org https://photon.komoot.io",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
].join("; ");

const GLOBAL_SECURITY_HEADERS = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: CSP_REPORT_ONLY,
  },
];

const TOKENIZED_ROUTE_HEADERS = [
  {
    key: "Referrer-Policy",
    value: "no-referrer",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["192.168.1.99", "127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: GLOBAL_SECURITY_HEADERS,
      },
      {
        source: "/trip/:path*",
        headers: TOKENIZED_ROUTE_HEADERS,
      },
      {
        source: "/plan/:path*",
        headers: TOKENIZED_ROUTE_HEADERS,
      },
      {
        source: "/vault/:path*",
        headers: TOKENIZED_ROUTE_HEADERS,
      },
      {
        source: "/finance/:path*",
        headers: TOKENIZED_ROUTE_HEADERS,
      },
      {
        source: "/u/:path*",
        headers: TOKENIZED_ROUTE_HEADERS,
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
