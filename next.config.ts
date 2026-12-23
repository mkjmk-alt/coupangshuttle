import type { NextConfig } from "next";
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const centerDir = 'public/data/centers';
const indexPath = 'public/data/shuttle_index.json';
const centers: Record<string, { shifts: Record<string, Record<string, unknown>> }> =
  existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')).centers : {};
// Feed the edge validator only public names. No timetable bodies or coordinates.
const routeNames = Object.fromEntries(Object.entries(centers).map(([code, card]) => [
  code, Object.fromEntries(Object.entries(card.shifts).map(([shift, routes]) => [shift, Object.keys(routes)])),
]));
const nextConfig: NextConfig = {
  // Limit public counters to centers in the same build as the passenger site.
  env: {
    SHUTTLE_ROUTE_NAMES: JSON.stringify(routeNames),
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
