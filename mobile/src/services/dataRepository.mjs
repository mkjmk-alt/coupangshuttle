const INDEX_CACHE_KEY = 'shuttle-index-cache-v1';
const CENTER_CACHE_PREFIX = 'shuttle-center-cache-v1:';

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validStop(stop, code, shift, route) {
  return isRecord(stop) && hasText(stop.Name) && typeof stop.Time === 'string'
    && [stop.Address, stop.Remarks, stop.Info].every(value => value == null || typeof value === 'string')
    && (stop['Center (EN)'] == null || stop['Center (EN)'] === code)
    && (stop.Shift == null || stop.Shift === shift)
    && (stop['Route Name'] == null || stop['Route Name'] === route);
}

function validateCenterShape(data, code, indexOnly = false) {
  if (!/^[A-Za-z0-9_-]+$/.test(code) || !isRecord(data) || data.code !== code ||
    !isRecord(data.center) || !isRecord(data.shifts)) {
    throw new Error(`센터 ${code} 자료 형식이 올바르지 않습니다.`);
  }
  // Shared timetables can be published before a center's address is available.
  if (!hasText(data.center.name) || (data.center.address != null && typeof data.center.address !== 'string')) {
    throw new Error(`센터 ${code} 기본 정보가 없습니다.`);
  }
  let routeCount = 0;
  for (const [shiftName, routes] of Object.entries(data.shifts)) {
    if (!hasText(shiftName) || !isRecord(routes)) {
      throw new Error(`센터 ${code} 근무조 자료가 올바르지 않습니다.`);
    }
    for (const [routeName, stops] of Object.entries(routes)) {
      if (!hasText(routeName) || !Array.isArray(stops)
        || !stops.every(stop => validStop(stop, code, shiftName, routeName))) {
        throw new Error(`센터 ${code} 노선 자료가 올바르지 않습니다.`);
      }
      if (indexOnly || stops.length) routeCount++;
    }
  }
  if (!routeCount) throw new Error(`센터 ${code} 노선이 없습니다.`);
  return data;
}

export function validateIndexPayload(payload) {
  if (!isRecord(payload) || !hasText(payload.version)) {
    throw new Error('셔틀 인덱스의 버전 정보가 없습니다.');
  }
  if (!isRecord(payload.centers) || !Object.keys(payload.centers).length) {
    throw new Error('셔틀 인덱스의 센터 정보가 없습니다.');
  }
  for (const [code, card] of Object.entries(payload.centers)) validateCenterShape(card, code, true);
  return payload;
}

export function validateCenterCard(payload, code) {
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
  #pendingWrites = new Map();

  constructor({ baseUrl = '', fetcher, storage = createBrowserStorage(), timeoutMs = 12000 } = {}) {
    const request = fetcher ?? ((...args) => globalThis.fetch(...args));
    if (typeof request !== 'function') throw new Error('데이터 요청 함수를 사용할 수 없습니다.');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetcher = request;
    this.storage = storage;
    this.timeoutMs = timeoutMs;
  }

  async #requestJson(url, signal) {
    throwIfCancelled(signal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, this.timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await this.fetcher(url, { cache: 'no-store', signal: controller.signal });
      if (!response?.ok) throw new Error(`${url} returned HTTP ${response?.status ?? 'unknown'}`);
      return await response.json();
    } catch (error) {
      throwIfCancelled(signal);
      // A timeout can use the last good copy. Navigation cancellation must not.
      if (controller.signal.aborted) throw new Error('셔틀 자료 요청 시간이 초과되었습니다.');
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async #readCache(key) {
    if (!this.storage) return null;
    await this.#pendingWrites.get(key)?.catch(() => {});
    const raw = await this.storage.get(key);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  // Device storage is asynchronous. Serialize writes per key so a slow, older
  // write cannot finish after a newer response or after a user clears the cache.
  async #enqueueWrite(key, operation) {
    const previous = this.#pendingWrites.get(key) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    this.#pendingWrites.set(key, current);
    try {
      await current;
    } finally {
      if (this.#pendingWrites.get(key) === current) this.#pendingWrites.delete(key);
    }
  }

  async #writeCache(key, payload) {
    if (!this.storage) return false;
    try {
      await this.#enqueueWrite(key, () => this.storage.set(key, JSON.stringify(payload)));
      return true;
    } catch {
      // A disk failure must not discard a verified network response.
      return false;
    }
  }

  async loadIndex(signal) {
    const url = `${this.baseUrl}/data/shuttle_index.json`;
    try {
      const data = validateIndexPayload(await this.#requestJson(url, signal));
      throwIfCancelled(signal);
      const cached = await this.#writeCache(INDEX_CACHE_KEY, { savedAt: new Date().toISOString(), data });
      throwIfCancelled(signal);
      return { data, source: 'network', cacheWriteFailed: !cached };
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
      const cached = await this.#writeCache(cacheKey, { savedAt, version, data });
      throwIfCancelled(signal);
      return { data, source: 'network', savedAt, version, cacheWriteFailed: !cached };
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
    await this.#enqueueWrite(INDEX_CACHE_KEY, () => this.storage.remove(INDEX_CACHE_KEY));
  }

  /** Load one snapshot per center. A single unavailable route source must not hide the others. */
  async loadCenters(codes, version, signal) {
    const entries = await Promise.all([...new Set(codes)].map(async code => {
      try {
        return [code, await this.loadCenter(code, version, signal)];
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') throw error;
        return [code, { source: 'error' }];
      }
    }));
    throwIfCancelled(signal);
    return Object.fromEntries(entries);
  }

  async clearCenterCache(code) {
    if (!this.storage || !/^[A-Za-z0-9_-]+$/.test(code)) return;
    const key = `${CENTER_CACHE_PREFIX}${code}`;
    await this.#enqueueWrite(key, () => this.storage.remove(key));
  }

  async clearAllCaches(centerCodes = []) {
    await this.clearCache();
    await Promise.all(centerCodes.map((code) => this.clearCenterCache(code)));
  }
}
