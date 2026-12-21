type ReactModule = typeof import('react');

const hostReact = (globalThis as { SubwayBuilderAPI?: { utils?: { React?: ReactModule } } })
  .SubwayBuilderAPI?.utils?.React;

export const React = hostReact as ReactModule;
export const h = hostReact?.createElement as ReactModule['createElement'];
export const Fragment = hostReact?.Fragment as ReactModule['Fragment'];

export function isReactAvailable(): boolean {
  return hostReact !== undefined && typeof hostReact.createElement === 'function';
}
