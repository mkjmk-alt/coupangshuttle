import fs from 'node:fs';
import path from 'node:path';
import { formatCenterAddress, formatCenterName } from '@/utils/centerDisplay';
import {
  collectQualityWarnings,
  summarizeCenter,
  type CenterDataLike,
  type CenterSummary,
} from '@/utils/dataSummary';

const CENTERS_DIR = path.join(process.cwd(), 'public', 'data', 'centers');
const META_PATH = path.join(process.cwd(), 'public', 'data', 'shuttle_meta.json');
const SAFE_CODE = /^[A-Za-z0-9_-]+$/;

export interface DataMetadata {
  sourceRunId?: string;
  sourceStartedAt?: string;
  sourceSha256?: string;
  lastUpdated?: string;
  lastAutoDeploy?: string;
  lastManualChange?: string | null;
}

export interface CenterDirectoryItem extends CenterSummary {
  region: string;
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function readDataMetadata(): DataMetadata {
  return readJsonFile<DataMetadata>(META_PATH) ?? {};
}

export function getCenterCodes(): string[] {
  try {
    return fs
      .readdirSync(CENTERS_DIR)
      .filter((fileName) => fileName.endsWith('.json'))
      .map((fileName) => fileName.slice(0, -5))
      .filter((code) => SAFE_CODE.test(code))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  } catch {
    return [];
  }
}

export function readCenter(code: string): CenterDataLike | null {
  if (!SAFE_CODE.test(code)) return null;
  const data = readJsonFile<CenterDataLike>(path.join(CENTERS_DIR, `${code}.json`));
  if (!data) return null;
  return {
    ...data,
    code: data.code || code,
  };
}

function getRegion(address: string): string {
  return address.split(/\s+/).filter(Boolean).slice(0, 2).join(' ') || '지역 미상';
}

export function getCenterDirectory(): CenterDirectoryItem[] {
  const reviewedAt = readDataMetadata().sourceStartedAt ?? '';

  return getCenterCodes().flatMap((code) => {
    const data = readCenter(code);
    if (!data) return [];
    const summary = summarizeCenter(data, reviewedAt);
    const address = formatCenterAddress(summary.address);
    return [{ ...summary, address, name: formatCenterName(summary.name, code), region: getRegion(address) }];
  });
}

export function getCenterSearchNames(): Record<string, string> {
  const index = readJsonFile<{ centers?: Record<string, CenterDataLike> }>(
    path.join(process.cwd(), 'public', 'data', 'shuttle_index.json'),
  );
  if (!index?.centers) return Object.fromEntries(getCenterDirectory().map(({ code, name }) => [code, name]));
  return Object.fromEntries(Object.entries(index.centers).map(([code, entry]) => [
    code, typeof entry.center?.name === 'string' ? formatCenterName(entry.center.name, code) : code,
  ]));
}

export function getCenterWarnings(code: string) {
  const data = readCenter(code);
  return data ? collectQualityWarnings(data) : [];
}
