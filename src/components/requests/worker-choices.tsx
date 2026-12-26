"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cleanName } from "@/domain/text";
import { ChoiceField, TextField } from "../ui/fields";
import { RatingText } from "../ui/marks";

/** Only texts: with hundreds of workers, everything more makes the page heavy. */
export type Candidate = { id: string; name: string; /** Null before the first rating. */ rating: string | null; place: string };

/** How many workers stand in the form at once. */
const SHOWN = 10;

const simple = (name: string) => cleanName(name).toLowerCase();

/** Workers to choose from, the best ones first. A search finds the others, and who is chosen stays in sight. */
export function WorkerChoices({ legend, workers, noRating }: { legend: string; workers: Candidate[]; noRating: string }) {
  const t = useTranslations("ui");
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);

  // The form is emptied after it was sent.
  useEffect(() => {
    const form = field.current?.form;
    const onReset = () => {
      setTyped("");
      setChosen([]);
    };
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, []);

  const matches = workers.filter(({ name }) => simple(name).includes(simple(typed)));
  const first = matches.slice(0, SHOWN);
  const others = workers.filter((worker) => chosen.includes(worker.id) && !first.includes(worker));

  return (
    <ChoiceField
      name="workerIds"
      legend={legend}
      many
      columns=""
      choices={[...first, ...others].map(({ id, name, rating, place }) => ({
        value: id,
        label: name,
        hint: (
          <>
            <RatingText text={rating} none={noRating} />
            <br />
            {place}
          </>
        ),
      }))}
      onChange={(id, isChosen) => setChosen((before) => (isChosen ? [...before, id] : before.filter((other) => other !== id)))}
      search={
        workers.length > SHOWN && (
          <>
            <TextField
              ref={field}
              name="search"
              type="search"
              dir="auto"
              autoComplete="off"
              label={t("searchName")}
              className="mt-2"
              aria-required={undefined}
              onChange={(event) => setTyped(event.target.value)}
              // Enter would send the whole form.
              onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            />
            <p aria-live="polite" className="mb-1 text-sm text-muted empty:hidden">
              {matches.length > SHOWN ? t("firstOf", { shown: SHOWN, count: matches.length }) : matches.length === 0 && t("nobodyFound")}
            </p>
          </>
        )
      }
    />
  );
}
