import { Link } from "@/i18n/navigation";

export type RequestLink = { id: string; title: string };

/** A short list of requests, as part of a sentence or a question. */
export function RequestLinks({ requests }: { requests: RequestLink[] }) {
  return (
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
  );
}
