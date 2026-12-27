import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatCode } from "@/domain/codes";
import { isolate } from "@/i18n/names";
import { renewCode } from "@/server/actions/properties";
import { CopyButton } from "../ui/copy-button";
import { ActionDialog } from "../ui/dialog";

/** The code a tenant needs, written the way people read it out loud, and the way to another one. */
export function UnitCode({ unitId, code, unit }: { unitId: string; code: string; unit: string }) {
  const t = useTranslations("properties");
  const name = { unit: isolate(unit) };
  const about = useTranslations("requests")("unit", name);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <div className="flex items-end gap-1">
        <p>
          <span className="block text-sm text-muted">{t("code")}</span>
          <span dir="ltr" className="font-display text-item font-bold tabular-nums">
            {formatCode(code)}
          </span>
        </p>
        <ActionDialog
          label={
            <>
              <RefreshCw aria-hidden className="size-5" />
              <span className="sr-only">{t("newCode", name)}</span>
            </>
          }
          look="quiet"
          className="-mb-2 min-w-11"
          title={t("newCodeTitle", name)}
          text={t("newCodeText")}
          action={renewCode}
          fields={{ unitId, code }}
          submit={t("newCodeAction")}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyButton code={formatCode(code)} kind="code" label={t("copyCode")} about={about} />
        <CopyButton code={code} kind="link" label={t("copyLink")} about={about} />
      </div>
    </div>
  );
}
