import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control py-2 text-center font-medium leading-snug transition-colors aria-disabled:cursor-default";

const looks = {
  primary: "px-5 bg-plate text-white hover:bg-plate-deep",
  secondary: "px-5 border-[1.5px] border-field bg-white hover:border-ink",
  quiet: "px-2 text-plate underline decoration-plate/40 underline-offset-4 hover:decoration-plate",
  danger: "px-5 bg-bad text-white hover:bg-bad-deep",
  quietDanger: "px-2 text-bad underline decoration-bad/40 underline-offset-4 hover:decoration-bad",
  onDusk: "px-5 bg-white text-ink hover:bg-sky-5",
  outlineOnDusk: "px-5 border-[1.5px] border-white/70 text-white hover:bg-white/10",
} as const;

export type Look = keyof typeof looks;

export function buttonClass(look: Look = "primary", className = "") {
  return `${base} ${looks[look]} ${className}`;
}

export function Button({ look, className, type = "button", ...props }: ComponentProps<"button"> & { look?: Look }) {
  return <button type={type} className={buttonClass(look, className)} {...props} />;
}

export function ButtonLink({ look, className, ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={buttonClass(look, className)} {...props} />;
}
