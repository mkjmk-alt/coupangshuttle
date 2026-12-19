import type { NextConfig } from "next";
import { existsSync, readdirSync } from 'node:fs';

const centerDir = 'public/data/centers';
const nextConfig: NextConfig = {
  // Limit public counters to centers in the same build as the passenger site.
  env: {
    SHUTTLE_CENTER_CODES: existsSync(centerDir)
      ? readdirSync(centerDir).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).join(',')
      : '',
  },
  // output: 'export',
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
