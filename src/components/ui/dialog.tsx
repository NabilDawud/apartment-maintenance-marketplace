"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { FormAction } from "@/domain/results";
import { ActionForm, SubmitButton } from "./action-form";
import { Button, type Look } from "./button";

type DialogProps = { label: ReactNode; look?: Look; className?: string; title: ReactNode; children: ReactNode };

const closeDialog = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest("dialog")?.close();

/** A button that opens a dialog. The browser's own dialog handles focus, Escape and the page behind it. */
export function Dialog({ label, look = "secondary", className, title, children }: DialogProps) {
  const t = useTranslations("ui");
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        look={look}
        className={className}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={id}
        onClose={() => setOpen(false)}
        // A press on the page behind closes it. Not a click: selecting text and letting go outside would count as one.
        onMouseDown={(event) => event.target === event.currentTarget && closeDialog(event)}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-control bg-white text-start text-ink"
      >
        <div className="p-6 sm:p-7">
          <div className="mb-3 flex items-start justify-between gap-4">
            <h2 id={id} className="text-section">
              {title}
            </h2>
            <button type="button" onClick={closeDialog} aria-label={t("close")} className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-control hover:bg-page">
              <X aria-hidden className="size-6" />
            </button>
          </div>
          {open && children}
        </div>
      </dialog>
    </>
  );
}

type ActionDialogProps = {
  label: ReactNode;
  look?: Look;
  className?: string;
  title: ReactNode;
  text?: ReactNode;
  action: FormAction;
  fields?: Record<string, string | number>;
  submit: ReactNode;
  submitLook?: Look;
  /** Extra form fields between the text and the buttons. */
  children?: ReactNode;
};

/** Asks before an action that cannot be undone, or that needs a few more words. */
export function ActionDialog({ label, look, className, title, text, action, fields, submit, submitLook, children }: ActionDialogProps) {
  const t = useTranslations("ui");
  return (
    <Dialog label={label} look={look} className={className} title={title}>
      <ActionForm action={action} fields={fields}>
        {text && <p className="text-muted">{text}</p>}
        {children && <div className="mt-5 grid gap-5">{children}</div>}
        <div className="mt-6 flex flex-wrap gap-3">
          <SubmitButton look={submitLook}>{submit}</SubmitButton>
          <Button look="secondary" onClick={closeDialog}>
            {t("back")}
          </Button>
        </div>
      </ActionForm>
    </Dialog>
  );
}
