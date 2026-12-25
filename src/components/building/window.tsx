import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { Light } from "@/server/queries/properties";

type Look = { light: Light; href?: string; title?: string };
type Props = Look & { label?: string; shop?: boolean };

/** One window or shop front. A window with a link says in words what its light means. */
export function Window({ label, shop, ...look }: Props) {
  return <Opening {...look} className={`window ${shop && look.light === "dark" ? "shutter" : ""}`} content={label ? <span dir="auto">{label}</span> : null} />;
}

/** The front door. It stands for the shared parts of the building, and is lit like a window. */
export function Door(look: Look) {
  return <Opening {...look} className="door" />;
}

function Opening({ light, href, title, className, content }: Look & { className: string; content?: ReactNode }) {
  if (!href) return <span aria-hidden={title ? undefined : true} role={title ? "img" : undefined} aria-label={title} className={className} data-light={light}>{content}</span>;
  return (
    <Link href={href} aria-label={title} title={title} className={`${className} hover:brightness-110`} data-light={light}>
      {content}
    </Link>
  );
}
