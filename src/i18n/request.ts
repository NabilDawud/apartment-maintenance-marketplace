import { getRequestConfig } from "next-intl/server";
import { TIME_ZONE } from "@/domain/dates";
import { languageOf } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = languageOf(await requestLocale);
  return { locale, timeZone: TIME_ZONE, messages: (await import(`../messages/${locale}.json`)).default };
});
