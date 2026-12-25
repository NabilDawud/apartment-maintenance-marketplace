"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Building } from "../building/building";
import { Button } from "../ui/button";
import { Plate } from "../ui/marks";
import type { Light } from "@/server/queries/properties";

/** Three made-up repairs. Each step says who has to do something, and with it whether the window is lit. */
const stories = {
  "11": { key: "cooling", lights: ["lit", "busy", "lit", "lit", "dark"] },
  "7": { key: "sink", lights: ["lit", "lit", "busy", "lit", "dark"] },
  "2": { key: "power", lights: ["lit", "lit", "busy", "lit", "dark"] },
} as const satisfies Record<string, { key: string; lights: readonly Light[] }>;

type Unit = keyof typeof stories;
const units = Object.keys(stories) as Unit[];
const start: Record<Unit, number> = { "11": 0, "7": 0, "2": 0 };
const LAST = 4;

export function LandingHero({ children }: { children: ReactNode }) {
  const t = useTranslations("landing");
  const [steps, setSteps] = useState(start);
  const [chosen, setChosen] = useState<Unit | null>(null);
  const story = chosen && stories[chosen];
  const step = chosen ? steps[chosen] : 0;
  const allDark = units.every((unit) => steps[unit] === LAST);

  const window = (label: string) => {
    if (!(label in stories)) return <span key={label} aria-hidden className="window" data-light="dark"><span>{label}</span></span>;
    const unit = label as Unit;
    return (
      <button key={label} type="button" aria-pressed={chosen === unit} aria-label={`${t("unit", { unit })}: ${t(`demo.${stories[unit].key}.title`)}`} onClick={() => setChosen(unit)} className="window aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-white" data-light={stories[unit].lights[steps[unit]]}>
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="relative mx-auto grid max-w-6xl gap-x-12 px-5 sm:px-8 lg:min-h-[37rem] lg:grid-cols-[1fr_auto] lg:grid-rows-[1fr_auto]">
      <div className="relative z-10 pb-10 pt-4 lg:pt-10">{children}</div>

      <div className="relative z-10 flex justify-center self-end lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Building
          columns={4}
          className="[--window:clamp(3.9rem,11vh,5.2rem)]"
          floors={[["9", "10", "11", "12"], ["5", "6", "7", "8"], ["1", "2", "3", "4"]].map((floor) => floor.map(window))}
          shops={[<span key="a" aria-hidden className="window shutter" data-light="dark" />, <span key="b" aria-hidden className="window shutter" data-light="dark" />]}
        />
      </div>

      <div className="relative z-10 -mx-5 bg-wall-deep px-5 py-5 sm:-mx-8 sm:px-8 lg:mx-0 lg:max-w-lg lg:bg-transparent lg:px-0 lg:pb-8 lg:pt-0">
        <div aria-live="polite" className="min-h-52 rounded-control bg-white p-5 text-ink sm:min-h-44 sm:p-6">
          {!story ? (
            <>
              <p className="font-display text-item font-bold">{t("tryTitle")}</p>
              <p className="mt-1 text-muted">{t("tryText")}</p>
              <Button className="mt-4" onClick={() => setChosen("7")}>
                {t("tryAction")}
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-start gap-4">
                <Plate>{chosen}</Plate>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-item font-bold">{t(`demo.${story.key}.title`)}</p>
                  <p className="mt-1">{t(`demo.${story.key}.s${(step + 1) as 1 | 2 | 3 | 4 | 5}`)}</p>
                </div>
              </div>
              <div className="mt-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
                {step < LAST ? (
                  <Button onClick={() => setSteps({ ...steps, [chosen]: step + 1 })}>{t(`demo.${story.key}.a${(step + 1) as 1 | 2 | 3 | 4}`)}</Button>
                ) : allDark ? (
                  <Button look="secondary" onClick={() => { setSteps(start); setChosen(null); }}>
                    <RotateCcw aria-hidden className="size-5" />
                    {t("again")}
                  </Button>
                ) : (
                  <span />
                )}
                <span className="text-sm text-muted">{allDark ? t("allDark") : t("outOf", { step: step + 1, total: LAST + 1 })}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
