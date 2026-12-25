"use client";

import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { limits } from "@/domain/limits";
import { rateWorker } from "@/server/actions/requests";
import { ActionForm, SubmitButton, useFormState } from "../ui/action-form";
import { TextArea } from "../ui/fields";

const stars = [1, 2, 3, 4, 5];

type Labels = { rating: string; comment: string; action: string; stars: string[] };

export function RatingForm({ requestId, labels }: { requestId: string; labels: Labels }) {
  return (
    <ActionForm action={rateWorker} fields={{ requestId }} className="mt-4 grid gap-4">
      <Stars labels={labels} />
      <TextArea name="comment" label={labels.comment} optional rows={2} maxLength={limits.reason} />
      <SubmitButton className="justify-self-start">{labels.action}</SubmitButton>
    </ActionForm>
  );
}

function Stars({ labels }: { labels: Labels }) {
  const t = useTranslations("errors");
  const { state } = useFormState();
  const id = useId();
  const [chosen, setChosen] = useState(0);
  const missing = state.status === "error" && state.field === "rating";
  return (
    <fieldset aria-describedby={missing ? id : undefined}>
      <legend className="font-medium">{labels.rating}</legend>
      <div className="-ms-1.5 grid max-w-55 grid-cols-5">
        {stars.map((star) => (
          <label key={star} className="grid h-11 place-items-center rounded-control has-focus-visible:outline-3 has-focus-visible:outline-plate">
            <input type="radio" name="rating" value={star} aria-label={labels.stars[star - 1]} onChange={() => setChosen(star)} className="sr-only" />
            <Star aria-hidden strokeWidth={1.5} className={`h-auto w-full max-w-8 transition-colors ${star <= chosen ? "fill-ink" : "fill-transparent text-muted"}`} />
          </label>
        ))}
      </div>
      {missing && (
        <p id={id} className="text-sm font-medium text-bad">
          {t("REQUIRED")}
        </p>
      )}
    </fieldset>
  );
}
