"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { MAX_NAME, PASSWORD_LENGTH } from "@/domain/account";
import type { AuthError } from "./request";

type Problem<Field extends string> = { field: Field | null; code: AuthError };

/** Where each problem is shown. Anything else appears above the button. */
const fieldsOf: Partial<Record<AuthError, string[]>> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: ["email"],
  INVALID_EMAIL: ["email"],
  EMAIL_TAKEN: ["email"],
  PASSWORD_TOO_SHORT: ["password", "newPassword"],
  PASSWORD_TOO_LONG: ["password", "newPassword"],
  INVALID_NAME: ["name"],
  INVALID_PASSWORD: ["currentPassword"],
};

export function useAuthForm<Field extends string>(fields: readonly Field[], send: (values: Record<Field, string>) => Promise<AuthError | null>, done: (form: HTMLFormElement) => "stay" | void) {
  const t = useTranslations("auth.errors");
  const form = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<Problem<Field> | null>(null);
  const [pending, setPending] = useState(false);

  const show = (next: Problem<Field>) => {
    setProblem(next);
    if (next.field) form.current?.querySelector<HTMLElement>(`[name="${next.field}"]`)?.focus();
  };
  const message = (code: AuthError) => t(code, { ...PASSWORD_LENGTH, name: MAX_NAME });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const element = event.currentTarget;
    const data = new FormData(element);
    const values = Object.fromEntries(fields.map((field) => [field, String(data.get(field) ?? "").trim() && String(data.get(field))])) as Record<Field, string>;
    const empty = fields.find((field) => !values[field]);
    if (empty) return show({ field: empty, code: empty === "role" ? "ROLE_REQUIRED" : "REQUIRED" });

    setPending(true);
    setProblem(null);
    const code = await send(values);
    // Leaving for another page keeps the button busy until the new page is there.
    if (!code && done(element) !== "stay") return;
    setPending(false);
    if (!code) return;
    const field = fields.find((name) => fieldsOf[code]?.includes(name)) ?? null;
    show({ field, code });
  }

  return {
    form: { ref: form, onSubmit, noValidate: true },
    pending,
    problem,
    error: (field: Field) => (problem?.field === field ? message(problem.code) : null),
    general: problem && !problem.field ? message(problem.code) : null,
  };
}
