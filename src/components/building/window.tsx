import { Link } from "@/i18n/navigation";
import type { Light } from "@/server/queries/properties";

type Props = { label?: string; light: Light; href?: string; title?: string; shop?: boolean };

/** One window or shop front. A window with a link says in words what its light means. */
export function Window({ label, light, href, title, shop }: Props) {
  const content = label ? <span dir="auto">{label}</span> : null;
  const className = `window ${shop && light === "dark" ? "shutter" : ""}`;
  if (!href) return <span aria-hidden={title ? undefined : true} role={title ? "img" : undefined} aria-label={title} className={className} data-light={light}>{content}</span>;
  return (
    <Link href={href} aria-label={title} title={title} className={`${className} hover:brightness-110`} data-light={light}>
      {content}
    </Link>
  );
}
