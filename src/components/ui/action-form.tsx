"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { loginPath } from "@/domain/account";
import { idle, type ActionState, type FormAction } from "@/domain/results";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button, buttonClass, type Look } from "./button";
import { closeDialog, DialogBox } from "./dialog-box";
import { useToast } from "./toast";

type FormStatus = { state: ActionState; pending: boolean };

const FormContext = createContext<FormStatus>({ state: idle, pending: false });

export const useFormState = () => useContext(FormContext);

type Props = {
  action: FormAction;
  children: ReactNode;
  /** Values the person does not type, such as the id of the request. */
  fields?: Record<string, string | number>;
  className?: string;
  /** Keep what was typed after a successful save, for forms that show saved values. */
  keep?: boolean;
  /** Asks before a change is sent, when it costs the person something. Changes in the `free` fields cost nothing. */
  ask?: { title: string; text: string; submit: string; free?: string[] };
};

// Browsers write every line end as \n in the value, but keep \r\n of a saved text in the default value.
const sameText = (field: HTMLInputElement | HTMLTextAreaElement) => field.value === field.defaultValue.replace(/\r\n/g, "\n");

/** Whether anything differs from what the form showed when the page was opened. */
const isChanged = (form: HTMLFormElement, free: string[] = []) =>
  [...form.elements]
    .filter((field) => !free.includes(field.getAttribute("name") ?? ""))
    .some(
      (field) =>
        ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && !sameText(field)) ||
        (field instanceof HTMLInputElement && field.checked !== field.defaultChecked) ||
        (field instanceof HTMLSelectElement && [...field.options].some((option) => option.selected !== option.defaultSelected)),
    );

/**
 * A form around a server action. Problems appear next to the field they belong to, what was typed stays,
 * a second press while the first is under way does nothing, and a dialog around the form closes when it is done.
 */
export function ActionForm({ action, children, fields, className, keep, ask }: Props) {
  const t = useTranslations("success");
  const ui = useTranslations("ui");
  const toast = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const question = useRef<HTMLDialogElement>(null);

  const [state, submit, pending] = useActionState(async (previous: ActionState, data: FormData): Promise<ActionState> => {
    let next: ActionState;
    try {
      next = await action(previous, data);
    } catch {
      // No connection, or the server restarted with a new version.
      return { status: "error", code: "FAILED" };
    }
    if (next.status === "success") {
      if (next.code) toast(t(next.code));
      if (next.to) router.push(next.to);
      if (!keep) form.current?.reset();
      form.current?.closest("dialog")?.close();
    }
    return next;
  }, idle);

  // Take the person to the field that needs attention.
  useEffect(() => {
    if (state.status !== "error" || !state.field) return;
    form.current?.querySelector<HTMLElement>(`[name="${CSS.escape(state.field)}"]`)?.focus();
  }, [state]);

  return (
    <FormContext value={{ state, pending }}>
      <form
        ref={form}
        noValidate
        action={submit}
        className={className}
        onSubmit={(event) => {
          // React clears a form after its action, also when the action failed. Submitting by hand keeps the text.
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          if (pending) return;
          if (ask && !question.current?.contains(submitter) && isChanged(event.currentTarget, ask.free)) return question.current?.showModal();
          question.current?.close();
          const data = new FormData(event.currentTarget, submitter);
          startTransition(() => submit(data));
        }}
      >
        {fields && Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        {children}
        <FormError hidden={fields ? Object.keys(fields) : []} />
        {ask && (
          <DialogBox ref={question} title={ask.title}>
            <p className="text-muted">{ask.text}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <SubmitButton>{ask.submit}</SubmitButton>
              <Button look="secondary" onClick={closeDialog}>
                {ui("back")}
              </Button>
            </div>
          </DialogBox>
        )}
      </form>
    </FormContext>
  );
}

/** Problems that do not belong to a field the person can see. */
function FormError({ hidden }: { hidden: string[] }) {
  const t = useTranslations("errors");
  const { state } = useFormState();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error" && !state.field) box.current?.scrollIntoView({ block: "nearest" });
  }, [state]);

  if (state.status !== "error" || (state.field && !hidden.includes(state.field))) return null;
  return (
    <div ref={box} role="alert" className="mt-4 flex gap-3 rounded-control bg-bad-wash px-4 py-3 text-bad-deep">
      <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
      <p>
        {t(state.code, { detail: state.detail ?? "" })}{" "}
        {state.code === "SIGNED_OUT" && <LogInAgain />}
      </p>
    </div>
  );
}

/** Leads back to this page with everything in its address, such as a filter or a chosen unit. */
function LogInAgain() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const query = useSearchParams().toString();
  return (
    <Link className="font-semibold underline" href={loginPath(query ? `${pathname}?${query}` : pathname)}>
      {t("logIn")}
    </Link>
  );
}

type SubmitProps = { children: ReactNode; look?: Look; className?: string; name?: string; value?: string };

export function SubmitButton({ children, look, className, name, value }: SubmitProps) {
  const t = useTranslations("ui");
  const { pending } = useFormState();
  return (
    <button type="submit" name={name} value={value} aria-disabled={pending} className={buttonClass(look, `${className ?? ""} ${pending ? "opacity-70" : ""}`)}>
      {children}
      {pending && (
        <>
          <LoaderCircle aria-hidden className="size-5 animate-spin" />
          <span className="sr-only">{t("sending")}</span>
        </>
      )}
    </button>
  );
}
