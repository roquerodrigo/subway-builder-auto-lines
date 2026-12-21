const hostReact = window.SubwayBuilderAPI?.utils?.React;
const { createElement, Fragment: HostFragment } = hostReact ?? {};

export const React = hostReact!;
export const h = createElement!;
export const Fragment = HostFragment!;

export function isReactAvailable(): boolean {
  return hostReact !== undefined && typeof hostReact.createElement === 'function';
}
