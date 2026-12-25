import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RequestRows } from "@/components/requests/rows";
import { Empty, Page } from "@/components/shell/page";
import { Tabs } from "@/components/shell/tabs";
import { ButtonLink } from "@/components/ui/button";
import { Rows } from "@/components/ui/rows";
import { isolate } from "@/i18n/names";
import { placeToFilter } from "@/server/queries/properties";
import { finishedRequests, openRequests } from "@/server/queries/requests";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const [viewer, t] = await Promise.all([requireViewer(), getTranslations("requests")]);
  return { title: t(viewer.role === "WORKER" ? "jobs" : "title") };
}

export default async function RequestsPage({ searchParams }: PageProps<"/[locale]/requests">) {
  const [viewer, t, ui, query] = await Promise.all([requireViewer(), getTranslations("requests"), getTranslations("ui"), searchParams]);
  const finished = query.view === "finished";
  const page = Math.min(1000, Math.max(1, Number.parseInt(String(query.page), 10) || 1));
  const only = await placeToFilter(viewer, query);
  const { rows, hasMore } = finished ? await finishedRequests(viewer, page, only?.place) : { rows: await openRequests(viewer, only?.place), hasMore: false };

  const link = (view: "open" | "finished", toPage = 1) => ({
    pathname: "/requests",
    query: { ...(view === "finished" ? { view } : {}), ...(only && ("unitId" in only.place ? { unit: only.place.unitId } : { building: only.place.buildingId })), ...(toPage > 1 ? { page: String(toPage) } : {}) },
  });
  const report = (viewer.role === "TENANT" || viewer.role === "OWNER") && <ButtonLink href="/requests/new">{t("report")}</ButtonLink>;

  return (
    <Page title={t(viewer.role === "WORKER" ? "jobs" : "title")} actions={report}>
      <Tabs
        label={t("title")}
        tabs={[
          { href: link("open"), label: t("open"), active: !finished },
          { href: link("finished"), label: t("finished"), active: finished },
        ]}
      />
      {only && (
        <p className="mb-5 flex flex-wrap items-center gap-x-4">
          <span className="font-medium">{only.unit ? t("filter", { unit: isolate(only.unit.label), building: isolate(only.building.name) }) : t("filterShared", { building: isolate(only.building.name) })}</span>
          <ButtonLink href={{ pathname: "/requests", query: finished ? { view: "finished" } : {} }} look="quiet">
            {t("showAll")}
          </ButtonLink>
        </p>
      )}
      {rows.length ? (
        <Rows strong={!finished}>
          <RequestRows rows={rows} />
        </Rows>
      ) : (
        <Empty>{finished ? t("noneFinished") : t(`noneOpen${viewer.role}`)}</Empty>
      )}
      {(page > 1 || hasMore) && (
        <nav aria-label={ui("pages")} className="mt-6 flex gap-3">
          {page > 1 && (
            <ButtonLink href={link("finished", page - 1)} look="secondary">
              {ui("previous")}
            </ButtonLink>
          )}
          {hasMore && (
            <ButtonLink href={link("finished", page + 1)} look="secondary">
              {ui("next")}
            </ButtonLink>
          )}
        </nav>
      )}
    </Page>
  );
}
