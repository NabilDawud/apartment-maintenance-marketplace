"use client";

import { useState } from "react";
import { limits } from "@/domain/limits";
import { openTender } from "@/server/actions/tenders";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ChoiceField, TextArea, TextField, type Choice } from "../ui/fields";
import { WorkerChoices, type Candidate } from "./worker-choices";

type Labels = Record<"who" | "invited" | "public" | "workers" | "noWorkers" | "noRating" | "name" | "nameHint" | "brief" | "briefHint" | "deadline" | "ask", string> & { publicHint: string | null };

/** Asks workers for offers: chosen ones, or everyone in the trade who works there. */
export function AskForm({ requestId, title, brief, days, workers, labels }: { requestId: string; title: string; brief: string; days: { min: string; max: string }; workers: Candidate[]; labels: Labels }) {
  const [mode, setMode] = useState(workers.length ? "INVITED" : "PUBLIC");
  const choices: Choice[] = [
    { value: "INVITED", label: labels.invited },
    { value: "PUBLIC", label: labels.public, hint: labels.publicHint },
  ];
  return (
    <ActionForm action={openTender} fields={{ requestId }} className="grid gap-6">
      {workers.length > 0 ? (
        <ChoiceField name="mode" legend={labels.who} choices={choices} defaultValue={mode} onChange={setMode} />
      ) : (
        <>
          <input type="hidden" name="mode" value="PUBLIC" />
          <p>{labels.noWorkers}</p>
        </>
      )}
      {mode === "INVITED" && <WorkerChoices legend={labels.workers} workers={workers} noRating={labels.noRating} />}
      <TextField name="title" label={labels.name} hint={labels.nameHint} maxLength={limits.requestTitle} defaultValue={title} />
      <TextArea name="brief" label={labels.brief} hint={labels.briefHint} maxLength={limits.brief} defaultValue={brief} />
      <TextField name="deadline" type="date" {...days} label={labels.deadline} optional className="max-w-xs" />
      <SubmitButton className="justify-self-start">{labels.ask}</SubmitButton>
    </ActionForm>
  );
}
