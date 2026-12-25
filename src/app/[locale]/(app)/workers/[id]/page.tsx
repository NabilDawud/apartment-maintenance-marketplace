import { cache } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Empty, Page, Section } from "@/components/shell/page";
import { ButtonLink } from "@/components/ui/button";
import { Fact, Facts } from "@/components/ui/facts";
import { Rating } from "@/components/ui/marks";
import { Reviews } from "@/components/workers/reviews";
import { namesIn } from "@/i18n/names";
import { workerPage } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

const load = cache(async (id: string) => {
  const viewer = await requireViewer("OWNER", "TENANT", "SUPER_ADMIN");
  const worker = await workerPage(viewer, id);
  if (!worker) notFound();
  return { viewer, worker };
});

export async function generateMetadata({ params }: PageProps<"/[locale]/workers/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).worker.name };
}

export default async function WorkerPage({ params }: PageProps<"/[locale]/workers/[id]">) {
  const { viewer, worker } = await load((await params).id);
  const [t, people, locale] = await Promise.all([getTranslations("workers"), getTranslations("people"), getLocale()]);
  return (
    <Page
      back={{ href: "/workers", label: t("title") }}
      title={<bdi>{worker.name}</bdi>}
      intro={<Rating rating={worker.rating} ratings={worker.ratings} />}
      actions={
        viewer.role === "SUPER_ADMIN" && (
          <ButtonLink href={`/people/${worker.id}`} look="secondary">
            {people("manage")}
          </ButtonLink>
        )
      }
    >
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <Facts className="content-start sm:grid-cols-2 lg:order-last lg:grid-cols-1">
          {worker.isAvailable && (
            <>
              <Fact label={t("trades")}>{namesIn(locale, worker.categories)}</Fact>
              <Fact label={t("areas")}>{namesIn(locale, worker.areas)}</Fact>
              <Fact label={t("experience")}>{t("years", { count: worker.years })}</Fact>
            </>
          )}
          <Fact label={t("record")}>{t("completed", { count: worker.completed })}</Fact>
        </Facts>
        <div className="min-w-0">
          {!worker.isAvailable && <p className="mb-10 max-w-prose">{t("unavailable")}</p>}
          {worker.bio && (
            <Section title={t("about")}>
              <p dir="auto" className="max-w-prose whitespace-pre-line wrap-anywhere">
                {worker.bio}
              </p>
            </Section>
          )}
          <Section title={t("reviews")}>{worker.reviews.length ? <Reviews reviews={worker.reviews} /> : <Empty>{t("noRating")}</Empty>}</Section>
        </div>
      </div>
    </Page>
  );
}
