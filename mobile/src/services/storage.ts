import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export interface KeyValueStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const isNative = Capacitor.isNativePlatform();

export const deviceStorage: KeyValueStorage = {
  async get(key) {
    if (isNative) return (await Preferences.get({ key })).value;
    return window.localStorage.getItem(key);
  },
  async set(key, value) {
    if (isNative) {
      await Preferences.set({ key, value });
      return;
    }
    window.localStorage.setItem(key, value);
  },
  async remove(key) {
    if (isNative) {
      await Preferences.remove({ key });
      return;
    }
    window.localStorage.removeItem(key);
  },
};
