import { cache } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Ratings } from "@/components/people/ratings";
import { Standing } from "@/components/people/standing";
import { RequestRows } from "@/components/requests/rows";
import { Empty, Page, Section } from "@/components/shell/page";
import { ButtonLink } from "@/components/ui/button";
import { Fact, Facts } from "@/components/ui/facts";
import { Rating } from "@/components/ui/marks";
import { Rows } from "@/components/ui/rows";
import { formatDate, formatDateTime } from "@/domain/dates";
import { isolate, namesIn } from "@/i18n/names";
import { personDetails } from "@/server/queries/people";
import { requireViewer } from "@/server/session";

const load = cache(async (id: string) => (await personDetails(await requireViewer("SUPER_ADMIN"), id)) ?? notFound());

export async function generateMetadata({ params }: PageProps<"/[locale]/people/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).name };
}

export default async function PersonPage({ params }: PageProps<"/[locale]/people/[id]">) {
  const person = await load((await params).id);
  const [t, ui, roles, workers, locale] = await Promise.all([getTranslations("people"), getTranslations("ui"), getTranslations("roles"), getTranslations("workers"), getLocale()]);
  const { worker, requests, ratings, decisions } = person;
  return (
    <Page back={{ href: "/people", label: t("title") }} title={<bdi>{person.name}</bdi>} intro={roles(person.role)}>
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="min-w-0">
          <Standing person={person} />
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Facts className="content-start sm:grid-cols-2 lg:grid-cols-1">
            <Fact label={t("email")}>
              <bdi>{person.email}</bdi>
            </Fact>
            <Fact label={t("joined")}>{formatDate(person.createdAt, locale)}</Fact>
            {worker && worker.categories.length > 0 && <Fact label={workers("trades")}>{namesIn(locale, worker.categories)}</Fact>}
            {worker && worker.areas.length > 0 && <Fact label={workers("areas")}>{namesIn(locale, worker.areas)}</Fact>}
            {worker && <Fact label={workers("record")}>{workers("completed", { count: worker.completed })}</Fact>}
          </Facts>
          {worker?.hasPage && (
            <ButtonLink href={`/workers/${person.id}`} look="quiet" className="mt-2 -ms-2">
              {t("openPage")}
            </ButtonLink>
          )}
        </div>
        <div className="min-w-0">
          {requests.length > 0 && (
            <Section title={t("requests")}>
              <Rows>
                <RequestRows rows={requests} />
              </Rows>
            </Section>
          )}
          {worker && (
            <Section title={t("ratings")} actions={worker.ratings > 0 && <Rating rating={worker.rating} ratings={worker.ratings} />}>
              {ratings.length ? <Ratings ratings={ratings} /> : <Empty>{workers("noRating")}</Empty>}
            </Section>
          )}
          {decisions.length > 0 && (
            <Section title={t("history")}>
              <ul className="divide-y divide-line border-y border-line">
                {decisions.map(({ id, action, reason, author, at }) => (
                  <li key={id} className="py-4">
                    <p className="font-medium">{t(`decisions.${action}`)}</p>
                    {reason && (
                      <p dir="auto" className="max-w-prose whitespace-pre-line wrap-anywhere">
                        {reason}
                      </p>
                    )}
                    <p className="text-sm text-muted">{ui("byline", { name: isolate(author), date: formatDateTime(at, locale) })}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
    </Page>
  );
}
