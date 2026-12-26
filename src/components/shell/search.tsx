import { useLocale, useTranslations } from "next-intl";
import Form from "next/form";
import { getPathname } from "@/i18n/navigation";
import { MAX_SEARCH } from "@/server/queries/search";
import { Button } from "../ui/button";
import { TextField } from "../ui/fields";

type Props = { href: "/people" | "/workers"; label: string; /** What was searched for. */ search: string; /** The filters that stay on, as in the address. */ keep: Record<string, string> };

/** Searches a long list. The words are in the address, so the way back leads to the same result. */
export function Search({ href, label, search, keep }: Props) {
  const t = useTranslations("ui");
  return (
    <Form action={getPathname({ href, locale: useLocale() })} className="mb-6 flex max-w-2xl flex-wrap items-end gap-3">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* The key empties the field when a filter or the way back changes the search. */}
      <TextField key={search} name="search" type="search" dir="auto" label={label} defaultValue={search} maxLength={MAX_SEARCH} aria-required={undefined} className="min-w-0 flex-1 basis-60" />
      <Button type="submit" look="secondary" className="min-h-[2.9rem]">
        {t("find")}
      </Button>
    </Form>
  );
}
