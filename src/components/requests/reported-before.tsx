"use client";

import { Info } from "lucide-react";
import { useId, useSyncExternalStore } from "react";

type Note = { tenancyId: string; categoryId: string; text: string };

const onChange = (update: () => void) => {
  document.addEventListener("change", update);
  return () => document.removeEventListener("change", update);
};

/** Appears in the form for a new report when an earlier tenant reported something in the chosen unit and trade. It never stops anybody. */
export function ReportedBefore({ notes }: { notes: Note[] }) {
  const id = useId();
  const text = useSyncExternalStore(
    onChange,
    () => {
      const form = document.getElementById(id)?.closest("form");
      if (!form) return "";
      const data = new FormData(form);
      return notes.find((note) => note.tenancyId === data.get("tenancyId") && note.categoryId === data.get("categoryId"))?.text ?? "";
    },
    () => "",
  );
  return (
    <div id={id} role="status">
      {text && (
        <p className="mt-3 flex gap-3 rounded-control bg-plate-wash px-4 py-3">
          <Info aria-hidden className="mt-1 size-5 shrink-0 text-plate" />
          <span className="min-w-0">{text}</span>
        </p>
      )}
    </div>
  );
}
