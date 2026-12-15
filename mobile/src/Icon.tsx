const paths = {
  map: 'M3 5.4 8.5 3l7 2.2L21 3v15.8l-5.5 2.2-7-2.2L3 21Z M8.5 3v15.8M15.5 5.2V21 M11 10.8c0-.8.5-1.4 1.3-1.4s1.3.6 1.3 1.4c0 .9-1.3 2-1.3 2s-1.3-1.1-1.3-2Z',
  pin: 'M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z M12 12.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z',
  heart: 'M20.8 8.8c0 5-8.8 10-8.8 10s-8.8-5-8.8-10A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.6Z',
  more: 'M5 6h14M5 12h14M5 18h14',
  search: 'm20 20-4.2-4.2M10.8 17a6.2 6.2 0 1 1 0-12.4 6.2 6.2 0 0 1 0 12.4Z',
  share: 'M18 8a3 3 0 1 0-2.8-4A3 3 0 0 0 18 8ZM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 22a3 3 0 1 0-2.8-4A3 3 0 0 0 18 22ZM8.6 10.4l6.7-3.1M8.6 13.6l6.7 3.1',
  refresh: 'M20 11a8 8 0 0 0-14.8-3L3 11m0 0V5m0 6h6M4 13a8 8 0 0 0 14.8 3L21 13m0 0v6m0-6h-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  copy: 'M8 8h11v12H8z M5 16H4V4h12v1',
  chevron: 'm6 9 6 6 6-6',
  bus: 'M4 16V6q0-3 3-3h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3ZM4 7h16M4 13h16M8 16h.5M16 16h.5M7 19v2M17 19v2',
  right: 'M9 5l7 7-7 7',
  check: 'M4 12l5 5L20 6',
  center: 'M3 21V8l9-5 9 5v13H3M7 21V11h10v10M7 14h10M7 17h10',
  route: 'M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M8 6h10a3 3 0 0 1 0 6H6a3 3 0 0 0 0 6h10',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  compare: 'M3 7h17l-4-4m5 14H4l4 4',
  close: 'M6 6l12 12M6 18 18 6',
  list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  near: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M12 2v3m0 14v3M2 12h3m14 0h3M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  photo: 'M3 5h18v14H3zM3 16l6-5 5 4 3-3 4 4M17 9h.1',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8h.1',
  chat: 'M3 20l1.5-4a9 9 0 1 1 4 4zM8 11h.1M12 11h.1M16 11h.1',
  help: 'M9 9a3 3 0 1 1 5 2c-1.6 1-2 1.8-2 3M12 17h.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  privacy: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8.5 11l2.5 2.5 5-5',
  trash: 'M3 6h18m-15 0 1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  up: 'M5 12l7-7 7 7M12 5v15',
  down: 'M5 12l7 7 7-7M12 19V4',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  collapse: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}
