const PATHS = {
  down: "M12 5v14m-6-6 6 6 6-6",
  up: "M12 19V5m-6 6 6-6 6 6",
  next: "m6 9 6 6 6-6",
  download: "M12 3v12m-5-5 5 5 5-5M5 21h14",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8",
  menu: "M4 6h16M4 12h16M4 18h16",
  lock: "M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4",
  hidden:
    "M10 5.1A10 10 0 0 1 22 12a14 14 0 0 1-2 2.9M6.6 6.6A14 14 0 0 0 2 12a10 10 0 0 0 15.4 5.4M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20",
};

/** The icons as the design draws them. Always beside a text, so nobody hears them. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
