"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button, ButtonLink } from "../ui/button";
import { Problem } from "./problem";

export type PageErrorProps = { error: unknown; retry: () => void };

export function PageError({ error, retry, home }: PageErrorProps & { home: "/" | "/dashboard" }) {
  const t = useTranslations("problems");
  useEffect(() => console.error(error), [error]);
  return (
    <Problem title={t("error")} text={t("errorText")}>
      <Button onClick={() => retry()}>{t("retry")}</Button>
      <ButtonLink href={home} look="secondary">
        {t("home")}
      </ButtonLink>
    </Problem>
  );
}
