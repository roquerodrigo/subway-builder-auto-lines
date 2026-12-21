import { cleanup } from '@testing-library/react';
import * as ReactModule from 'react';
import { afterEach } from 'vitest';

Object.defineProperty(globalThis, 'SubwayBuilderAPI', {
  configurable: true,
  value: { utils: { React: ReactModule } },
  writable: true,
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
