const paths = {
  bookmark: "M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z",
  check: "m4 12 5 5L20 6",
  plus: "M12 4v16M4 12h16",
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4M17 3v4M3 10h18",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  error: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6m0 3v.1",
  empty: "M5 4h14l3 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5ZM2 14h6l1 2h6l1-2h6",
  wide: "M4 4h16q1 0 1 1v11H3V5q0-1 1-1ZM12 16v4m-4 0h8",
  narrow: "M7 3q0-1 1-1h8q1 0 1 1v18q0 1-1 1H8q-1 0-1-1ZM11 19h2",
  external: "M5 19 19 5M6 5h13v13",
  arrow: "M4 12h16m-6-6 6 6-6 6",
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
