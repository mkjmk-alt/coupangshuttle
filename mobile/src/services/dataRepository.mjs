const INDEX_CACHE_KEY = 'shuttle-index-cache-v1';
const CENTER_CACHE_PREFIX = 'shuttle-center-cache-v1:';

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateCenterShape(data, code) {
  if (!isRecord(data) || !isRecord(data.center) || !isRecord(data.shifts)) {
    throw new Error(`센터 ${code} 자료 형식이 올바르지 않습니다.`);
  }
  if (!hasText(data.center.name) || !hasText(data.center.address)) {
    throw new Error(`센터 ${code} 기본 정보가 없습니다.`);
  }
  for (const [shiftName, routes] of Object.entries(data.shifts)) {
    if (!hasText(shiftName) || !isRecord(routes)) {
      throw new Error(`센터 ${code} 근무조 자료가 올바르지 않습니다.`);
    }
    for (const [routeName, stops] of Object.entries(routes)) {
      if (!hasText(routeName) || !Array.isArray(stops)) {
        throw new Error(`센터 ${code} 노선 자료가 올바르지 않습니다.`);
      }
    }
  }
  return data;
}

export function validateIndexPayload(payload) {
  if (!isRecord(payload) || !hasText(payload.version)) {
    throw new Error('셔틀 인덱스의 버전 정보가 없습니다.');
  }
  if (!isRecord(payload.centers)) {
    throw new Error('셔틀 인덱스의 센터 정보가 없습니다.');
  }
  return payload;
}

export function validateCenterCard(payload, code) {
  if (!/^[A-Za-z0-9_-]+$/.test(code)) {
    throw new Error('센터 코드가 올바르지 않습니다.');
  }
  return validateCenterShape(payload, code);
}

export class LatestRequestTracker {
  #tokens = new Map();

  begin(scope) {
    const token = Symbol(scope);
    this.#tokens.set(scope, token);
    return token;
  }

  isCurrent(scope, token) {
    return this.#tokens.get(scope) === token;
  }
}

function createBrowserStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return {
    async get(key) { return window.localStorage.getItem(key); },
    async set(key, value) { window.localStorage.setItem(key, value); },
    async remove(key) { window.localStorage.removeItem(key); },
  };
}

function throwIfCancelled(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Request cancelled', 'AbortError');
}

export class DataRepository {
  constructor({ baseUrl = '', fetcher, storage = createBrowserStorage() } = {}) {
    const request = fetcher ?? ((...args) => globalThis.fetch(...args));
    if (typeof request !== 'function') throw new Error('데이터 요청 함수를 사용할 수 없습니다.');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetcher = request;
    this.storage = storage;
  }

  async #requestJson(url, signal) {
    const response = await this.fetcher(url, { cache: 'no-store', signal });
    if (!response?.ok) throw new Error(`${url} returned HTTP ${response?.status ?? 'unknown'}`);
    return response.json();
  }

  async #readCache(key) {
    if (!this.storage) return null;
    const raw = await this.storage.get(key);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  async #writeCache(key, payload) {
    if (!this.storage) return;
    await this.storage.set(key, JSON.stringify(payload));
  }

  async loadIndex(signal) {
    const url = `${this.baseUrl}/data/shuttle_index.json`;
    try {
      const data = validateIndexPayload(await this.#requestJson(url, signal));
      throwIfCancelled(signal);
      await this.#writeCache(INDEX_CACHE_KEY, { savedAt: new Date().toISOString(), data });
      throwIfCancelled(signal);
      return { data, source: 'network' };
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error;
      const cached = await this.#readCache(INDEX_CACHE_KEY);
      throwIfCancelled(signal);
      if (cached?.data) return { data: validateIndexPayload(cached.data), source: 'cache', savedAt: cached.savedAt ?? '' };
      throw error instanceof Error ? error : new Error('셔틀 인덱스를 불러오지 못했습니다.');
    }
  }

  async loadCenter(code, version = '', signal) {
    const safeCode = encodeURIComponent(code);
    const query = version ? `?v=${encodeURIComponent(version)}` : '';
    const url = `${this.baseUrl}/data/centers/${safeCode}.json${query}`;
    const cacheKey = `${CENTER_CACHE_PREFIX}${code}`;
    try {
      const data = validateCenterCard(await this.#requestJson(url, signal), code);
      throwIfCancelled(signal);
      const savedAt = new Date().toISOString();
      await this.#writeCache(cacheKey, { savedAt, version, data });
      throwIfCancelled(signal);
      return { data, source: 'network', savedAt, version };
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error;
      const cached = await this.#readCache(cacheKey);
      throwIfCancelled(signal);
      if (cached?.data) {
        return {
          data: validateCenterCard(cached.data, code),
          source: 'cache',
          savedAt: cached.savedAt ?? '',
          version: cached.version ?? '',
        };
      }
      throw error instanceof Error ? error : new Error(`센터 ${code} 정보를 불러오지 못했습니다.`);
    }
  }

  async clearCache() {
    if (!this.storage) return;
    await this.storage.remove(INDEX_CACHE_KEY);
  }

  async clearCenterCache(code) {
    if (!this.storage || !/^[A-Za-z0-9_-]+$/.test(code)) return;
    await this.storage.remove(`${CENTER_CACHE_PREFIX}${code}`);
  }

  async clearAllCaches(centerCodes = []) {
    await this.clearCache();
    await Promise.all(centerCodes.map((code) => this.clearCenterCache(code)));
  }
}
