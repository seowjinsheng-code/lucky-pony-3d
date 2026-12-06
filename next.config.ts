import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Everything runs in the browser (rosters and photos stay in IndexedDB), so
  // the site is exported as plain static files.
  output: "export",
};

export default nextConfig;
