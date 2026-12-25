import { Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatDateTime } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { showComment } from "@/server/actions/people";
import { addComment } from "@/server/actions/requests";
import { isolate } from "@/i18n/names";
import type { FeedItem, RequestDetails } from "@/server/queries/requests";
import { HideComment, HiddenNote } from "../people/hide";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { CheckField, TextArea } from "../ui/fields";

/** Everything that happened, oldest first: steps and comments in one line of time. */
export function Feed({ request }: { request: Pick<RequestDetails, "id" | "feed" | "can" | "tenant" | "work"> }) {
  const t = useTranslations("request");
  const events = useTranslations("events");
  const people = useTranslations("people");
  const ui = useTranslations("ui");
  const locale = useLocale();
  const readers = request.tenant === "none" ? (request.work ? "commentReadersOwnerJob" : "commentReadersOwner") : request.work ? "commentReadersJob" : "commentReaders";
  const byline = ({ author, at }: FeedItem) => {
    const date = formatDateTime(at, locale);
    return author === null ? date : ui("byline", { name: isolate(author), date });
  };
  return (
    <>
      <ol className="border-s-2 border-line">
        {request.feed.map((item) => (
          <li key={item.id} className="relative pb-6 ps-6 last:pb-2">
            <span aria-hidden className={`absolute -start-[0.4375rem] top-2 size-3 rounded-[2px] ring-4 ring-page ${item.kind === "event" ? "bg-plate" : "bg-sky-4"}`} />
            {item.kind === "event" ? (
              <>
                <p className="font-medium">{events(item.action)}</p>
                <p className="text-sm text-muted">
                  {byline(item)}
                </p>
                {item.reason && (
                  <p dir="auto" className="mt-1.5 max-w-prose whitespace-pre-line">
                    {item.reason}
                  </p>
                )}
              </>
            ) : (
              <div className="max-w-prose rounded-control border border-line bg-white px-4 py-3">
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                  {byline(item)}
                  {item.isPrivate && request.can.choosePrivacy && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                      <Lock aria-hidden className="size-4" />
                      {t("privateTag")}
                    </span>
                  )}
                </p>
                <p dir="auto" className="mt-1 whitespace-pre-line">
                  {item.text}
                </p>
                {item.isHidden && <HiddenNote reason={item.hiddenReason} />}
                {request.can.moderate &&
                  (item.isHidden ? (
                    <ActionForm action={showComment} fields={{ commentId: item.id }}>
                      <SubmitButton look="quiet" className="-ms-2">
                        {people("showComment")}
                      </SubmitButton>
                    </ActionForm>
                  ) : (
                    <HideComment commentId={item.id} />
                  ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {request.can.comment && (
        // Until a worker is chosen, the form sends what its hint says: one may be chosen while someone is writing.
        <ActionForm action={addComment} fields={{ requestId: request.id, ...(request.work ? {} : { private: "on" }) }} className="mt-6 grid max-w-prose gap-3">
          <TextArea name="text" label={t("comment")} hint={t(readers)} rows={3} maxLength={limits.comment} />
          {request.can.choosePrivacy && <CheckField name="private" label={t("commentPrivate")} hint={t("commentPrivateHint")} />}
          <SubmitButton look="secondary" className="justify-self-start">
            {t("commentAction")}
          </SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
