import { useTranslations } from "next-intl";

/** Says that a form is on its way, for people who don't see the wheel in the button. Most of them send it with Enter, away from the button. */
export function Sending({ pending }: { pending: boolean }) {
  const t = useTranslations("ui");
  return (
    <span role="status" className="sr-only">
      {pending && t("sending")}
    </span>
  );
}
