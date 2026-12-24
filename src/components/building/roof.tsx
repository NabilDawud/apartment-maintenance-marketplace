/** What stands on a roof here: water tanks, a solar heater, a dish and the head of the stairs. */

const dark = "var(--color-wall-deep)";
const light = "var(--color-wall-light)";

const Tank = ({ height }: { height: number }) => (
  <svg viewBox="0 0 34 38" height={height} aria-hidden>
    <path fill={dark} d="M12 1h10v4H12zM2 30V10a5 5 0 0 1 5-5h20a5 5 0 0 1 5 5v20zM5 30h4v8H5zM25 30h4v8h-4z" />
    <path stroke={light} strokeWidth="1.5" d="M2 14h30M2 21.5h30" />
  </svg>
);

const SolarHeater = () => (
  <svg viewBox="0 0 60 46" height={46} aria-hidden>
    <path fill={dark} d="M13 12h3v8h-3zM44 12h3v8h-3zM11 38h3v8h-3zM46 38h3v8h-3z" />
    <rect x="4" y="1" width="52" height="12" rx="6" fill={dark} />
    <path fill={light} d="M9 17h42v22H9z" />
    <path stroke={dark} strokeWidth="2" d="M9 17h42v22H9zM19.5 17v22M30 17v22M40.5 17v22" fill="none" />
  </svg>
);

const Dish = () => (
  <svg viewBox="0 0 34 40" height={38} aria-hidden>
    <path fill={dark} d="M5 5a17 17 0 0 0 23 23zM15 25h3.5v15H15z" />
    <path stroke={dark} strokeWidth="2" d="M16.500 16.500 26 7" />
    <circle cx="27" cy="6" r="2.600" fill={dark} />
  </svg>
);

const Stairs = () => (
  <svg viewBox="0 0 58 50" height={50} aria-hidden>
    <path fill={dark} d="M4 6h50v44H4zM0 2h58v5H0z" />
    <path fill={light} d="M35 24h11v26H35z" />
  </svg>
);

export function Roof({ columns }: { columns: number }) {
  return (
    <div aria-hidden className="mx-auto flex w-[86%] items-end justify-around">
      <Tank height={36} />
      {columns >= 4 && <Tank height={30} />}
      {columns >= 4 && <Stairs />}
      {columns >= 3 && <SolarHeater />}
      {columns >= 2 && <Dish />}
    </div>
  );
}
