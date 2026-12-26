import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Page, Panel, Section } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ChoiceField, TextArea, TextField } from "@/components/ui/fields";
import { CategoryIcon } from "@/components/ui/category-icon";
import { Light, Rating } from "@/components/ui/marks";
import { Reviews } from "@/components/workers/reviews";
import { limits } from "@/domain/limits";
import { nameIn } from "@/i18n/names";
import { submitProfile } from "@/server/actions/account";
import { ownProfile } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("profile"))("title") };
}

const explained = ["PENDING_REVIEW", "APPROVED", "SUSPENDED"] as const;

export default async function ProfilePage() {
  const viewer = await requireViewer("WORKER");
  const [t, ui, locale, { profile, categories, areas, record, reviews }] = await Promise.all([getTranslations("profile"), getTranslations("ui"), getLocale(), ownProfile(viewer)]);
  const status = profile?.status ?? "DRAFT";
  const isMyTurn = status === "DRAFT" || status === "CHANGES_REQUESTED" || status === "REJECTED";
  const known = explained.find((item) => item === status);
  const isChecked = status === "APPROVED" || status === "PENDING_REVIEW";
  const reason = status !== "APPROVED" && profile?.decisionReason;

  return (
    <Page title={t("title")} narrow>
      <section className={`rounded-control border p-5 sm:p-7 ${isMyTurn ? "border-lamp bg-lamp-wash" : "border-line bg-white"}`}>
        <div className="flex items-start gap-4">
          <Light state={isMyTurn ? "lit" : status === "PENDING_REVIEW" ? "busy" : "dark"} className="mt-2 origin-top scale-125" />
          <div className="min-w-0">
            <h2 className="text-section">{t(status)}</h2>
            {known && <p className="mt-1.5">{t(`${known}Text`)}</p>}
            {reason && (
              <p dir="auto" className="mt-1.5 whitespace-pre-line">
                {t("reason", { reason })}
              </p>
            )}
          </div>
        </div>
      </section>

      {status !== "SUSPENDED" && (
        <Panel className="mt-6">
          {status === "APPROVED" && <p className="mb-6 text-muted">{t("again")}</p>}
          <ActionForm action={submitProfile} keep ask={status === "APPROVED" ? { title: t("againTitle"), text: t("again"), submit: t("send"), free: ["areaIds"] } : undefined} className="grid gap-7">
            <ChoiceField
              name="categoryIds"
              legend={t("trades")}
              many
              defaultValue={profile?.categories.map((item) => item.categoryId)}
              choices={categories.map((category) => ({ value: category.id, label: nameIn(locale, category), icon: <CategoryIcon code={category.code} /> }))}
            />
            <ChoiceField name="areaIds" legend={t("areas")} hint={isChecked ? `${t("areasHint")} ${t("areasFree")}` : t("areasHint")} many defaultValue={profile?.serviceAreas.map((item) => item.areaId)} choices={areas.map((area) => ({ value: area.id, label: nameIn(locale, area) }))} />
            <TextField
              name="yearsOfExperience"
              type="text"
              inputMode="numeric"
              maxLength={2}
              label={t("years")}
              className="max-w-40"
              defaultValue={profile?.categories.length ? Math.max(...profile.categories.map((item) => item.yearsOfExperience)) : ""}
            />
            <TextArea name="bio" label={t("bio")} hint={t("bioHint")} optional maxLength={limits.bio} defaultValue={profile?.bio ?? ""} />
            <SubmitButton className="justify-self-start">{isChecked ? ui("save") : t("send")}</SubmitButton>
          </ActionForm>
        </Panel>
      )}

      {reviews.length > 0 && (
        <Section title={t("ratings")} className="mt-12!">
          <p className="mb-4">
            <Rating {...record} />
          </p>
          <Reviews reviews={reviews} />
        </Section>
      )}
    </Page>
  );
}
