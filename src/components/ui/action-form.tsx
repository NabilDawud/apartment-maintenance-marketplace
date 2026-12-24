"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { idle, type ActionState, type FormAction } from "@/domain/results";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { buttonClass, type Look } from "./button";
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
};

/**
 * A form around a server action. Problems appear next to the field they belong to, what was typed stays,
 * a second press while the first is under way does nothing, and a dialog around the form closes when it is done.
 */
export function ActionForm({ action, children, fields, className, keep }: Props) {
  const t = useTranslations("success");
  const toast = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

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
          const data = new FormData(event.currentTarget, submitter);
          startTransition(() => submit(data));
        }}
      >
        {fields && Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        {children}
        <FormError hidden={fields ? Object.keys(fields) : []} />
      </form>
    </FormContext>
  );
}

/** Problems that do not belong to a field the person can see. */
function FormError({ hidden }: { hidden: string[] }) {
  const t = useTranslations("errors");
  const nav = useTranslations("nav");
  const pathname = usePathname();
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
        {state.code === "SIGNED_OUT" && (
          <Link className="font-semibold underline" href={{ pathname: "/login", query: { next: pathname } }}>
            {nav("logIn")}
          </Link>
        )}
      </p>
    </div>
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
