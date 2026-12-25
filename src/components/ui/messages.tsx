import { useLocale, useTranslations } from "next-intl";
import { formatDateTime } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { isolate } from "@/i18n/names";
import { sendOfferMessage } from "@/server/actions/tenders";
import { ActionForm, SubmitButton } from "./action-form";
import { TextArea } from "./fields";

type Message = { id: string; message: string; createdAt: Date; mine: boolean; author?: string };

/** The conversation between the owner and one worker about one offer. */
export function Messages({ offerId, messages, canWrite }: { offerId: string; messages: Message[]; canWrite: boolean }) {
  const t = useTranslations("tender");
  const roles = useTranslations("roles");
  const ui = useTranslations("ui");
  const locale = useLocale();
  return (
    <div>
      {messages.length > 0 && (
        <ol className="grid gap-3">
          {messages.map((item) => (
            <li key={item.id} className={`max-w-[34rem] rounded-control px-4 py-2.5 ${item.mine ? "justify-self-end bg-plate-wash" : "justify-self-start bg-page"}`}>
              <p className="text-sm text-muted">
                {ui("byline", { name: isolate(item.mine ? t("you") : (item.author ?? roles("OWNER"))), date: formatDateTime(item.createdAt, locale) })}
              </p>
              <p dir="auto" className="whitespace-pre-line">
                {item.message}
              </p>
            </li>
          ))}
        </ol>
      )}
      {canWrite && (
        <ActionForm action={sendOfferMessage} fields={{ offerId }} className="mt-4 grid max-w-xl gap-3">
          <TextArea name="message" label={t("message")} rows={2} maxLength={limits.comment} />
          <SubmitButton look="secondary" className="justify-self-start">
            {t("send")}
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
