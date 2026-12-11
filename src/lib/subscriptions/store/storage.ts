/** Where a Subscription store keeps data on this device. */
export interface DeviceStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** This browser's localStorage. Does nothing during server rendering. */
export const browserStorage: DeviceStorage = {
  get(key) {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      console.error('Failed to save to local storage', err);
    }
  },
  remove(key) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing to remove
    }
  },
};

/** Storage that lives only as long as the object. For tests. */
export function memoryStorage(initial: Record<string, unknown> = {}): DeviceStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => void data.set(key, value),
    remove: (key) => void data.delete(key),
  };
}

export function readJson<T>(storage: DeviceStorage, keys: string[], fallback: T): T {
  for (const key of keys) {
    const saved = storage.get(key);
    if (!saved) continue;
    try {
      return JSON.parse(saved) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function writeJson(storage: DeviceStorage, key: string, value: unknown): void {
  storage.set(key, JSON.stringify(value));
}
