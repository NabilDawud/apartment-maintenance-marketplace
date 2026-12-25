import { useTranslations } from "next-intl";
import { limits } from "@/domain/limits";
import { askToJoin } from "@/server/actions/properties";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { TextField } from "../ui/fields";

/** One code is enough: it belongs to one unit. */
export function JoinForm({ look }: { look?: "primary" | "secondary" }) {
  const t = useTranslations("properties");
  return (
    <ActionForm action={askToJoin} className="grid max-w-md gap-4">
      <TextField name="code" label={t("code")} hint={t("codeHint")} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={limits.code} dir="ltr" className="rtl:[&_input]:text-end" />
      <SubmitButton look={look} className="justify-self-start">{t("ask")}</SubmitButton>
    </ActionForm>
  );
}
