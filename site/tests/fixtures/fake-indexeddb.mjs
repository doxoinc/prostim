// IndexedDB as far as phone.js uses it: stores of records by key, ranges of keys, transactions that complete.
export function fakeIndexedDb() {
  const databases = new Map();
  const later = fn => setTimeout(fn, 0);
  class Range { constructor(lower, upper, lowerOpen) { this.lower = lower; this.upper = upper; this.lowerOpen = lowerOpen; } includes(key) { return (this.lowerOpen ? key > this.lower : key >= this.lower) && key <= this.upper; } }
  globalThis.IDBKeyRange = { bound: (lower, upper, lowerOpen = false) => new Range(lower, upper, lowerOpen) };
  const done = value => ({ result: value });
  const inRange = (data, range, count) => [...data.entries()].filter(([key]) => !range || range.includes(key)).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).slice(0, count || undefined);
  return {
    open(name) {
      const request = {};
      later(() => {
        let stores = databases.get(name);
        const fresh = !stores;
        if (fresh) { stores = new Map(); databases.set(name, stores); }
        request.result = {
          objectStoreNames: { contains: store => stores.has(store) },
          createObjectStore: store => stores.set(store, new Map()),
          transaction(storeName) {
            const data = stores.get(storeName);
            const transaction = {
              objectStore: () => ({
                get: key => done(data.get(key)),
                put: (value, key) => { data.set(key, value); return done(key); },
                delete: key => { for (const known of [...data.keys()]) if (key instanceof Range ? key.includes(known) : known === key) data.delete(known); return done(undefined); },
                getAll: (range, count) => done(inRange(data, range, count).map(([, value]) => value)),
                getAllKeys: (range, count) => done(inRange(data, range, count).map(([key]) => key))
              })
            };
            later(() => transaction.oncomplete?.());
            return transaction;
          }
        };
        if (fresh) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
}
