"use client";

import Image from "next/image";
import { useState } from "react";
import { limits } from "@/domain/limits";
import { openTender } from "@/server/actions/tenders";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ChoiceField, TextArea, TextField, type Choice } from "../ui/fields";
import { WorkerChoices, type Candidate } from "./worker-choices";

type Labels = Record<"who" | "invited" | "public" | "workers" | "noWorkers" | "noRating" | "name" | "nameHint" | "brief" | "briefHint" | "photos" | "photosHint" | "deadline" | "ask", string> & { publicHint: string | null };

type Photo = { id: string; width: number; height: number; forWorkers: boolean; name: string };

/** Asks workers for offers: chosen ones, or everyone in the trade who works there. */
export function AskForm({ requestId, title, brief, photos, days, workers, labels }: { requestId: string; title: string; brief: string; photos: Photo[]; days: { min: string; max: string }; workers: Candidate[]; labels: Labels }) {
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
      {photos.length > 0 && (
        <ChoiceField
          name="photoIds"
          legend={labels.photos}
          hint={labels.photosHint}
          many
          columns="@sm:grid-cols-2 @xl:grid-cols-3"
          defaultValue={photos.filter(({ forWorkers }) => forWorkers).map(({ id }) => id)}
          choices={photos.map(({ id, width, height, name }) => ({ value: id, label: name, icon: <Image unoptimized src={`/api/photos/${id}`} width={width} height={height} alt="" className="size-16 shrink-0 rounded-[2px] object-cover" /> }))}
        />
      )}
      <TextField name="deadline" type="date" {...days} label={labels.deadline} optional className="max-w-xs" />
      <SubmitButton className="justify-self-start">{labels.ask}</SubmitButton>
    </ActionForm>
  );
}
