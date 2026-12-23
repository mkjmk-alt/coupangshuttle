const icons = {
  analytics: 'M4 3v17h17M9 15v-4m5 4V5m5 10V8',
  revenue: 'M3 5h18v14H3zM3 9h18M7 15h4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  map: 'M2 5l6-2 8 2 6-2v16l-6 2-8-2-6 2V5 M8 3v16 M16 5v16',
  pin: 'M20 10c0 5.4-8 12-8 12S4 15.4 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  center: 'M3 21V8l9-5 9 5v13H3M7 21V11h10v10M7 14h10M7 17h10',
  book: 'M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1ZM12 5v15',
  save: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21Z',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15.5 15.5l5 5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  bus: 'M4 16V6q0-3 3-3h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3ZM4 7h16M4 13h16M8 16h.5M16 16h.5M7 19v2M17 19v2',
  route: 'M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M8 6h10a3 3 0 0 1 0 6H6a3 3 0 0 0 0 6h10',
  compare: 'M3 7h17l-4-4m5 14H4l4 4',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12l4.5 4.5L19 7',
  share: 'M9 8l3-4 3 4M12 4v11M6 11H4v10h16V11h-2',
  faq: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .6-1 2M12 17v.1',
  contact: 'M21 11.5a9 9 0 0 1-9 8.5 11 11 0 0 1-4-.8L3 21l1.4-5A9 9 0 1 1 21 11.5M8 11.5h.1M12 11.5h.1M16 11.5h.1',
  more: 'M4 12h.1M12 12h.1M20 12h.1',
  updates: 'M3 4v6h6M3 10a9 9 0 1 1 1.5 7M12 7v5l3 2',
  privacy: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8.5 11l2.5 2.5 5-5',
  file: 'M5 3h10l4 4v14H5ZM9 11h6M9 15h5M14 3v5h5',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  collapse: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
  out: 'M8 5H4v15h15v-5M13 4h7v7M20 4 10 14',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
};

export default function ShuttleIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg className="shuttle-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === 'more' ? 3.6 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}
