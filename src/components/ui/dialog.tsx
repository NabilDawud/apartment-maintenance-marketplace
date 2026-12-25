"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";
import type { FormAction } from "@/domain/results";
import { ActionForm, SubmitButton } from "./action-form";
import { Button, type Look } from "./button";
import { closeDialog, DialogBox } from "./dialog-box";

type DialogProps = { label: ReactNode; look?: Look; className?: string; title: ReactNode; children: ReactNode };

/** A button that opens a dialog. */
export function Dialog({ label, look = "secondary", className, title, children }: DialogProps) {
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
      <DialogBox ref={dialog} title={title} onClose={() => setOpen(false)}>
        {open && children}
      </DialogBox>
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
