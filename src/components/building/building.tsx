import type { CSSProperties, ReactNode } from "react";
import { Roof } from "./roof";
import { Door } from "./window";

type Props = {
  columns: number;
  /** Rows of windows, top floor first. */
  floors: ReactNode[][];
  /** Shops at street level, split around the door. */
  shops?: ReactNode[];
  /** The front door, for the shared parts. Without one it is only drawn. */
  door?: ReactNode;
  sign?: string;
  /** Low windows need a larger share of their height for the number. */
  small?: boolean;
  /** Sets the height of the windows with `[--window:4rem]`. */
  className?: string;
};

/** The front of a building. Callers decide what each window is: a link, a button or just a window. */
export function Building({ columns, floors, shops = [], door, sign, small, className = "" }: Props) {
  const middle = Math.ceil(shops.length / 2);
  const width = `calc(${Math.max(columns, 2)} * 4.6rem + 2rem)`;
  return (
    <div className={`max-w-full shrink-0 ${className}`} style={{ ...(small ? { "--bar": 0.54, "--window-text": "1.1rem" } : {}), width } as CSSProperties}>
      <Roof columns={Math.max(columns, 2)} />
      <div className="border-t-[10px] border-wall-light bg-wall px-4 pt-4">
        {floors.map((floor, index) => (
          <div key={index} className="mb-3 grid gap-3 border-b-[3px] border-wall-deep pb-3.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {floor}
          </div>
        ))}
        {sign && (
          <p className="mx-auto mb-3 w-fit max-w-full truncate rounded-[3px] bg-plate px-3 font-display text-[1.05rem] font-semibold leading-7 text-white">{sign}</p>
        )}
        <div className="flex items-end justify-center gap-3">
          <Street>{shops.slice(0, middle)}</Street>
          {door ?? <Door light="dark" />}
          <Street>{shops.slice(middle)}</Street>
        </div>
      </div>
    </div>
  );
}

function Street({ children }: { children: ReactNode[] }) {
  return <div className="flex min-w-0 flex-1 gap-2 *:min-w-0 *:flex-1">{children}</div>;
}
