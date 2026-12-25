import { useTranslations } from "next-intl";
import { limits } from "@/domain/limits";
import { isolate } from "@/i18n/names";
import { hideComment, hideRating } from "@/server/actions/people";
import type { RatedBy } from "@/server/services/people";
import { ActionDialog } from "../ui/dialog";
import { TextArea } from "../ui/fields";

/** Marks something that only administrators still see. */
export function HiddenNote({ reason }: { reason: string | null }) {
  const t = useTranslations("people");
  return <p className="mt-1.5 max-w-prose font-medium text-bad wrap-anywhere">{t("hidden", { reason: isolate(reason ?? "") })}</p>;
}

function Reason() {
  const t = useTranslations("people");
  return <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />;
}

export function HideComment({ commentId }: { commentId: string }) {
  const t = useTranslations("people");
  return (
    <ActionDialog className="-ms-2" label={t("hideComment")} look="quietDanger" title={t("hideCommentTitle")} text={t("hideCommentText")} action={hideComment} fields={{ commentId }} submit={t("hideComment")} submitLook="danger">
      <Reason />
    </ActionDialog>
  );
}

export function HideRating({ ratingId, by }: { ratingId: string; by: RatedBy }) {
  const t = useTranslations("people");
  return (
    <ActionDialog className="-ms-2" label={t("hideRating")} look="quietDanger" title={t("hideRatingTitle")} text={t("hideRatingText")} action={hideRating} fields={{ ratingId, by }} submit={t("hideRating")} submitLook="danger">
      <Reason />
    </ActionDialog>
  );
}
