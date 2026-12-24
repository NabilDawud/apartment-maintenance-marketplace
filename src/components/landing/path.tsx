import { useTranslations } from "next-intl";
import { Light } from "../ui/marks";

const people = ["TENANT", "OWNER", "WORKER"] as const;

/** One repair: whose turn it is at each step. */
const path = [
  { who: 0, text: "p1" },
  { who: 1, text: "p2" },
  { who: 2, text: "p3" },
  { who: 1, text: "p4" },
  { who: 2, text: "p5" },
  { who: 0, text: "p6" },
  { who: 1, text: "p7" },
] as const;

/** The light moves from person to person. Three columns on wide screens, one line of steps on phones. */
export function RepairPath() {
  const t = useTranslations("landing.path");
  const roles = useTranslations("roles");
  return (
    <div>
      <div aria-hidden className="hidden grid-cols-3 gap-0 border-b-2 border-ink pb-2 md:grid">
        {people.map((person) => (
          <p key={person} className="font-display text-item font-bold">
            {roles(person)}
          </p>
        ))}
      </div>
      <ol className="md:pt-7">
        {path.map(({ who, text }, index) => {
          const previous = index ? path[index - 1].who : null;
          return (
            <li key={text} className="relative grid grid-cols-[auto_1fr] gap-x-4 pb-7 last:pb-0 md:grid-cols-3 md:gap-x-0 md:pb-0">
              {/* Phones: a line down to the next step. */}
              {index < path.length - 1 && <span aria-hidden className="absolute bottom-0 start-[0.36rem] top-7 border-s-2 border-sky-4 md:hidden" />}
              {previous !== null && <Handover from={previous} to={who} />}
              <span className="pt-1 md:hidden">
                <Light state={index === path.length - 1 ? "dark" : "lit"} />
              </span>
              <div className="md:row-start-2 md:flex md:gap-3.5 md:pe-6" data-column={who}>
                <Light state={index === path.length - 1 ? "dark" : "lit"} className="mt-1.5 max-md:hidden" />
                <p>
                  <span className="block font-semibold md:sr-only">{roles(people[who])}</span>
                  {t(text)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The line that carries the light to the next person's column. */
function Handover({ from, to }: { from: number; to: number }) {
  const forward = to > from;
  const span = { gridColumn: `${Math.min(from, to) + 1} / ${Math.max(from, to) + 1}` };
  return (
    <span aria-hidden className="ms-[0.36rem] -me-[0.42rem] mb-1.5 mt-1.5 hidden h-10 md:grid" style={span}>
      <span className={`border-b-2 border-sky-4 ${forward ? "rounded-es-[6px] border-s-2" : "rounded-ee-[6px] border-e-2"}`} />
      <span className={`-mt-0.5 border-t-2 border-sky-4 ${forward ? "rounded-se-[6px] border-e-2" : "rounded-ss-[6px] border-s-2"}`} />
    </span>
  );
}
