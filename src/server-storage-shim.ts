// Server-only (imported by main.server.ts, never part of the browser bundle).
// Many components read localStorage / sessionStorage while they start. Node has no such
// storage, so during the build-time pre-render of the home page those reads threw and
// Angular gave up on the whole page - it shipped an empty shell and the visitor only saw
// the page after ~600 KB of JavaScript had run. An empty in-memory storage makes the
// pre-render show the page exactly as a logged-out visitor sees it.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => (data.has(String(key)) ? (data.get(String(key)) as string) : null),
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(String(key));
    },
    setItem: (key: string, value: string) => {
      data.set(String(key), String(value));
    },
  } as Storage;
}

for (const name of ['localStorage', 'sessionStorage'] as const) {
  let usable = false;
  try {
    usable = typeof (globalThis as any)[name]?.getItem === 'function';
    if (usable) (globalThis as any)[name].getItem('__probe__');
  } catch {
    usable = false;
  }
  if (!usable) {
    Object.defineProperty(globalThis, name, {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  }
}

export {};
