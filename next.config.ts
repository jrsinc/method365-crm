import type { NextConfig } from "next";

// ngrok tunnel hostnames, so the dev server can be shared over a public URL.
const TUNNELS = ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app", "*.ngrok.dev", "*.ngrok.io"];

const nextConfig: NextConfig = {
  // scripts/update.sh builds into a separate folder (NEXT_DIST_DIR) while the live site keeps running from .next,
  // then swaps the folders only if the build succeeded.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: [],
  allowedDevOrigins: TUNNELS,
  // 12 MB: HR documents, receipts and payslip PDFs (10 MB each); company logos (1 MB) and quote PDFs for emails (about 2 MB).
  experimental: {
    serverActions: { allowedOrigins: TUNNELS, bodySizeLimit: "12mb" },
    // The sign-in check (src/proxy.ts) reads every request first and cuts bodies at 10 MB by default, which broke
    // uploads of files close to 10 MB ("Failed to parse body as FormData"). Same limit as server actions.
    proxyClientMaxBodySize: "12mb",
    // Pages loaded ahead when a link is pointed at (components/link.tsx) are kept 30 s, not the default 5 min,
    // so a page opened again shows current data. Any save (server action) clears them anyway.
    staleTimes: { static: 30 },
  },
  // The Employees module is gone: a person is a user, and their HR details are on their user page.
  async redirects() {
    return [{ source: "/employees", destination: "/directory", permanent: false }, { source: "/employees/:path*", destination: "/directory", permanent: false }];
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
