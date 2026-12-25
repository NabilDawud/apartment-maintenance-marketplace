import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Filters } from "@/components/shell/filters";
import { Empty, Page } from "@/components/shell/page";
import { TradeMark } from "@/components/tenders/rows";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Rating } from "@/components/ui/marks";
import { Row, Rows } from "@/components/ui/rows";
import { nameIn, namesIn } from "@/i18n/names";
import { activeCategories, listWorkers } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("workers"))("title") };
}

export default async function WorkersPage({ searchParams }: PageProps<"/[locale]/workers">) {
  const viewer = await requireViewer("OWNER", "TENANT", "SUPER_ADMIN");
  const [t, locale, categories, query] = await Promise.all([getTranslations("workers"), getLocale(), activeCategories(), searchParams]);
  const chosen = categories.find((category) => category.code === query.category);
  const workers = await listWorkers(viewer, chosen?.id);
  const filters = [{ code: undefined, label: t("all") }, ...categories.map((category) => ({ code: category.code, label: nameIn(locale, category) }))];

  return (
    <Page title={t("title")} intro={t("text")}>
      <Filters
        label={t("trades")}
        filters={filters.map(({ code, label }) => ({
          href: { pathname: "/workers", query: code ? { category: code } : {} },
          label,
          icon: code && <CategoryIcon code={code} className="size-5" />,
          active: code === chosen?.code,
        }))}
      />
      {workers.length ? (
        <Rows>
          {workers.map((worker) => (
            <Row
              key={worker.id}
              href={`/workers/${worker.id}`}
              mark={<TradeMark code={chosen?.code ?? worker.categories[0]?.code ?? ""} />}
              title={worker.name}
              place={namesIn(locale, worker.categories)}
              step={
                <span className="flex flex-wrap gap-x-6">
                  <Rating rating={worker.rating} ratings={worker.ratings} />
                  <span>{t("completed", { count: worker.completed })}</span>
                  <span className="text-muted">{namesIn(locale, worker.areas)}</span>
                </span>
              }
            />
          ))}
        </Rows>
      ) : (
        <Empty>{t("none")}</Empty>
      )}
      {viewer.role === "OWNER" && <p className="mt-6 max-w-prose text-muted">{t("how")}</p>}
    </Page>
  );
}
