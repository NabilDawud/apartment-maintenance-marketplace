import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export type OpenRequest = { id: string; title: string };

/** Before somebody moves out: the requests that are not finished, and what happens to them. */
export function StillOpen({ requests, text }: { requests: OpenRequest[]; text: string }) {
  const t = useTranslations("properties");
  return (
    <div>
      <p className="font-medium">{t("stillOpen", { count: requests.length })}</p>
      <ul className="mt-1 divide-y divide-line border-y border-line">
        {requests.map(({ id, title }) => (
          <li key={id}>
            <Link href={`/requests/${id}`} className="flex min-h-11 items-center py-2 underline decoration-line underline-offset-4 hover:decoration-ink">
              <span dir="auto" className="min-w-0 wrap-anywhere">
                {title}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3">{text}</p>
    </div>
  );
}
