import { useTranslations } from "next-intl";
import { RequestLinks, type RequestLink } from "../requests/request-links";

/** Before somebody moves out: the requests that are not finished, and what happens to them. */
export function StillOpen({ requests, text }: { requests: RequestLink[]; text: string }) {
  const t = useTranslations("properties");
  return (
    <div>
      <p className="font-medium">{t("stillOpen", { count: requests.length })}</p>
      <RequestLinks requests={requests} />
      <p className="mt-3">{text}</p>
    </div>
  );
}
