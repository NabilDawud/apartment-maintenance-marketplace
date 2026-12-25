import { useTranslations } from "next-intl";
import { formatCode } from "@/domain/codes";
import { isolate } from "@/i18n/names";
import { CopyButton } from "../ui/copy-button";

/** The code a tenant needs, written the way people read it out loud. */
export function UnitCode({ code, unit }: { code: string; unit: string }) {
  const t = useTranslations("properties");
  const about = useTranslations("requests")("unit", { unit: isolate(unit) });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <p>
        <span className="block text-sm text-muted">{t("code")}</span>
        <span dir="ltr" className="font-display text-item font-bold tabular-nums">
          {formatCode(code)}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <CopyButton code={formatCode(code)} kind="code" label={t("copyCode")} about={about} />
        <CopyButton code={code} kind="link" label={t("copyLink")} about={about} />
      </div>
    </div>
  );
}
