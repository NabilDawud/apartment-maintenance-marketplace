"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useFormState } from "./action-form";

type Common = { name: string; label: ReactNode; hint?: ReactNode; optional?: boolean; className?: string };

function useError(name: string) {
  const t = useTranslations("errors");
  const { state } = useFormState();
  return state.status === "error" && state.field === name ? t(state.code, { detail: state.detail ?? "" }) : null;
}

function describedBy(id: string, hint: ReactNode, error: string | null) {
  return [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
}

export function FieldError({ id, error }: { id: string; error: string | null }) {
  return (
    <p id={`${id}-error`} aria-live="polite" className="text-sm font-medium text-bad empty:hidden">
      {error}
    </p>
  );
}

function Label({ htmlFor, label, optional }: { htmlFor: string; label: ReactNode; optional?: boolean }) {
  const t = useTranslations("ui");
  return (
    <label htmlFor={htmlFor} className="font-medium">
      {label}
      {optional && <span className="font-normal text-muted"> ({t("optional")})</span>}
    </label>
  );
}

const Hint = ({ id, children }: { id: string; children: ReactNode }) =>
  children ? (
    <p id={`${id}-hint`} className="text-sm text-muted">
      {children}
    </p>
  ) : null;

type TextProps = Common & Omit<ComponentProps<"input">, "name" | "className" | "id"> & { error?: string | null };

export function TextField({ name, label, hint, optional, className = "", error: outerError, ...input }: TextProps) {
  const id = useId();
  const formError = useError(name);
  const error = outerError ?? formError;
  return (
    <div className={`grid content-start gap-1 ${className}`}>
      <Label htmlFor={id} label={label} optional={optional} />
      <Hint id={id}>{hint}</Hint>
      <input id={id} name={name} className="control" aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} aria-required={!optional} {...input} />
      <FieldError id={id} error={error} />
    </div>
  );
}

export function PasswordField({ name, label, hint, className = "", error = null, ...input }: TextProps) {
  const t = useTranslations("ui");
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className={`grid content-start gap-1 ${className}`}>
      <Label htmlFor={id} label={label} />
      <Hint id={id}>{hint}</Hint>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          dir="ltr"
          className="control pe-13 rtl:text-end"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          aria-required
          {...input}
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-label={t(visible ? "hidePassword" : "showPassword")}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 end-0 grid w-12 place-items-center rounded-control text-muted hover:text-ink"
        >
          <Icon aria-hidden className="size-5" />
        </button>
      </div>
      <FieldError id={id} error={error} />
    </div>
  );
}

type AreaProps = Common & { maxLength: number; rows?: number; defaultValue?: string };

export function TextArea({ name, label, hint, optional, className = "", maxLength, rows = 4, defaultValue = "" }: AreaProps) {
  const t = useTranslations("ui");
  const id = useId();
  const error = useError(name);
  const box = useRef<HTMLTextAreaElement>(null);
  const [length, setLength] = useState(defaultValue.length);
  const left = Math.max(0, maxLength - length);

  // Emptying a form after it was sent does not count as a change.
  useEffect(() => {
    const form = box.current?.form;
    const onReset = () => setLength(defaultValue.length);
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, [defaultValue]);

  return (
    <div className={`grid content-start gap-1 ${className}`}>
      <Label htmlFor={id} label={label} optional={optional} />
      <Hint id={id}>{hint}</Hint>
      <textarea
        ref={box}
        id={id}
        name={name}
        rows={rows}
        dir="auto"
        maxLength={maxLength}
        defaultValue={defaultValue}
        className="control field-sizing-content max-h-96"
        style={{ minHeight: `${rows * 1.75 + 1.3}rem` }}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        aria-required={!optional}
        onChange={(event) => setLength(event.target.value.length)}
      />
      {left < maxLength * 0.15 && <p className="text-sm text-muted">{t("charactersLeft", { count: left })}</p>}
      <FieldError id={id} error={error} />
    </div>
  );
}

type Option = { value: string; label: string };
type SelectProps = Common & { options: (Option | { group: string; options: Option[] })[]; defaultValue?: string; placeholder?: boolean };

const optionTag = ({ value, label }: Option) => (
  <option key={value} value={value}>
    {label}
  </option>
);

export function SelectField({ name, label, hint, optional, className = "", options, defaultValue, placeholder }: SelectProps) {
  const t = useTranslations("ui");
  const id = useId();
  const error = useError(name);
  return (
    <div className={`grid content-start gap-1 ${className}`}>
      <Label htmlFor={id} label={label} optional={optional} />
      <Hint id={id}>{hint}</Hint>
      <select id={id} name={name} defaultValue={defaultValue ?? (placeholder ? "" : undefined)} className="control" aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)}>
        {placeholder && <option value="">{t("choose")}</option>}
        {options.map((option, index) =>
          "group" in option ? (
            <optgroup key={index} label={option.group}>
              {option.options.map(optionTag)}
            </optgroup>
          ) : (
            optionTag(option)
          ),
        )}
      </select>
      <FieldError id={id} error={error} />
    </div>
  );
}

type CheckProps = { name: string; value?: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean };

export function CheckField({ name, value, label, hint, defaultChecked }: CheckProps) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} aria-describedby={hint ? `${id}-hint` : undefined} className="size-5 shrink-0 accent-plate" />
        {label}
      </label>
      {hint && (
        <div className="-mt-1.5 ps-8">
          <Hint id={id}>{hint}</Hint>
        </div>
      )}
    </div>
  );
}

export type Choice = { value: string; label: ReactNode; hint?: ReactNode; icon?: ReactNode };

type ChoiceProps = {
  name: string;
  legend: ReactNode;
  hint?: ReactNode;
  choices: Choice[];
  /** One answer (radio buttons) or several (checkboxes). */
  many?: boolean;
  defaultValue?: string | string[];
  /** Depends on the room for the choices (`@lg:`), not on the screen: the same field stands in wide and narrow places. */
  columns?: string;
  onChange?: (value: string, isChosen: boolean) => void;
  error?: string | null;
  /** Stands between the question and the choices. */
  search?: ReactNode;
};

/** Choices as large targets: easier to press on a phone than a drop-down list. */
export function ChoiceField({ name, legend, hint, choices, many, defaultValue, columns = "@md:grid-cols-2", onChange, error: outerError, search }: ChoiceProps) {
  const id = useId();
  const formError = useError(name);
  const error = outerError ?? formError;
  const chosen = [defaultValue ?? []].flat();
  return (
    <fieldset className="@container grid gap-1" aria-describedby={describedBy(id, hint, error)}>
      <legend className="font-medium">{legend}</legend>
      <Hint id={id}>{hint}</Hint>
      {search}
      <div className={`mt-1 grid gap-2.5 ${columns}`}>
        {choices.map((choice) => (
          <label
            key={choice.value}
            className="flex min-h-13 items-center gap-3 rounded-control border-[1.5px] border-field bg-white px-4 py-2.5 transition-colors hover:border-ink has-checked:border-plate has-checked:bg-plate-wash @max-xs:px-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-plate"
          >
            <input
              type={many ? "checkbox" : "radio"}
              name={name}
              value={choice.value}
              defaultChecked={chosen.includes(choice.value)}
              onChange={(event) => onChange?.(choice.value, event.target.checked)}
              className="size-5 shrink-0 accent-plate outline-none"
            />
            {choice.icon}
            <span className="min-w-0">
              <span className="block font-medium">{choice.label}</span>
              {choice.hint && <span className="block text-sm text-muted">{choice.hint}</span>}
            </span>
          </label>
        ))}
      </div>
      <FieldError id={id} error={error} />
    </fieldset>
  );
}
