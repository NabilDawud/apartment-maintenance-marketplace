import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Form from "next/form";
import { PersonRows } from "@/components/people/rows";
import { Filters } from "@/components/shell/filters";
import { Empty, Page } from "@/components/shell/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { Rows } from "@/components/ui/rows";
import { getPathname } from "@/i18n/navigation";
import { listPeople, lists, MAX_SEARCH, type List } from "@/server/queries/people";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("people"))("title") };
}

export default async function PeoplePage({ searchParams }: PageProps<"/[locale]/people">) {
  const viewer = await requireViewer("SUPER_ADMIN");
  const [t, ui, locale, query] = await Promise.all([getTranslations("people"), getTranslations("ui"), getLocale(), searchParams]);
  const show = lists.find((list) => list === query.show) ?? "all";
  const search = typeof query.search === "string" ? query.search : "";
  const page = Math.min(1000, Math.max(1, Number.parseInt(String(query.page), 10) || 1));
  const { rows, hasMore } = await listPeople(viewer, { search, show, page });

  const link = (list: List, toPage = 1) => ({
    pathname: "/people",
    query: { ...(search ? { search } : {}), ...(list === "all" ? {} : { show: list }), ...(toPage > 1 ? { page: String(toPage) } : {}) },
  });

  return (
    <Page title={t("title")}>
      <Form action={getPathname({ href: "/people", locale })} className="mb-6 flex max-w-2xl flex-wrap items-end gap-3">
        {show !== "all" && <input type="hidden" name="show" value={show} />}
        {/* The key empties the field when a filter or the way back changes the search. */}
        <TextField key={search} name="search" type="search" dir="auto" label={t("search")} defaultValue={search} maxLength={MAX_SEARCH} aria-required={undefined} className="min-w-0 flex-1 basis-60" />
        <Button type="submit" look="secondary" className="min-h-[2.9rem]">
          {t("find")}
        </Button>
      </Form>
      <Filters label={t("title")} filters={lists.map((list) => ({ href: link(list), label: t(`lists.${list}`), active: list === show }))} />
      {rows.length ? (
        <Rows>
          <PersonRows rows={rows} />
        </Rows>
      ) : (
        <Empty>{t(show === "stopped" && !search ? "noneStopped" : "none")}</Empty>
      )}
      {(page > 1 || hasMore) && (
        <nav aria-label={ui("pages")} className="mt-6 flex gap-3">
          {page > 1 && (
            <ButtonLink href={link(show, page - 1)} look="secondary">
              {ui("previous")}
            </ButtonLink>
          )}
          {hasMore && (
            <ButtonLink href={link(show, page + 1)} look="secondary">
              {ui("next")}
            </ButtonLink>
          )}
        </nav>
      )}
    </Page>
  );
}
