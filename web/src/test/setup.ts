import '@testing-library/jest-dom/vitest';

// Node 25 and later have their own localStorage, which is undefined without a storage file and
// hides the one from jsdom. Put jsdom's back so tests behave the same on every Node version.
if (!globalThis.localStorage) {
  const { jsdom } = globalThis as unknown as { jsdom: { window: Window } };
  Object.defineProperty(globalThis, 'localStorage', { value: jsdom.window.localStorage });
}
