import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Empty, Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ActionDialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/fields";
import { Fact, Facts } from "@/components/ui/facts";
import { formatDate } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { isolate, namesIn } from "@/i18n/names";
import { reviewProfile } from "@/server/actions/account";
import { pendingProfiles } from "@/server/queries/workers";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("reviews"))("title") };
}

/** What stood here in the approved version. */
const Before = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="mt-1.5 block max-w-prose border-s-4 border-plate ps-3 text-muted">
    <span className="font-medium">{label}</span> {children}
  </span>
);

export default async function ReviewsPage() {
  const viewer = await requireViewer("SUPER_ADMIN");
  const [t, workers, locale, profiles] = await Promise.all([getTranslations("reviews"), getTranslations("workers"), getLocale(), pendingProfiles(viewer)]);
  return (
    <Page title={t("title")}>
      {!profiles.length && <Empty>{t("none")}</Empty>}
      <ul className="grid gap-6">
        {profiles.map((profile) => {
          // The decision belongs to the version on this screen.
          const version = { workerId: profile.id, revision: profile.revision };
          const name = isolate(profile.name);
          const { before } = profile;
          const isSame = before && before.categories === null && before.years === null && before.bio === null;
          return (
            <li key={profile.id} id={profile.id} className="scroll-mt-24 rounded-control border border-line bg-white p-5 sm:p-7">
              <h2 className="text-section">
                <bdi>{profile.name}</bdi>
              </h2>
              {profile.submittedAt && <p className="text-muted">{t("submitted", { date: formatDate(profile.submittedAt, locale) })}</p>}
              {profile.approvedBefore && <p className="mt-1 font-medium">{t(!before ? "update" : isSame ? "updateSame" : "updateMarked")}</p>}
              <Facts className="mt-5 sm:grid-cols-2">
                <Fact label={workers("trades")}>
                  {namesIn(locale, profile.categories)}
                  {before?.categories && <Before label={t("before")}>{namesIn(locale, before.categories)}</Before>}
                </Fact>
                <Fact label={workers("areas")}>{namesIn(locale, profile.areas)}</Fact>
                <Fact label={workers("experience")}>
                  {workers("years", { count: profile.years })}
                  {before && before.years !== null && <Before label={t("before")}>{workers("years", { count: before.years })}</Before>}
                </Fact>
                <Fact label={t("email")}>
                  <bdi>{profile.email}</bdi>
                </Fact>
                <Fact label={workers("about")} className="sm:col-span-2">
                  {profile.bio ? (
                    <span dir="auto" className="block max-w-prose">
                      {profile.bio}
                    </span>
                  ) : (
                    t("noBio")
                  )}
                  {before && before.bio !== null && <Before label={t("before")}>{before.bio ? <bdi>{before.bio}</bdi> : t("noBio")}</Before>}
                </Fact>
              </Facts>
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <ActionForm action={reviewProfile} fields={{ ...version, decision: "APPROVED" }}>
                  <SubmitButton>{t("approve")}</SubmitButton>
                </ActionForm>
                <ActionDialog label={t("return")} title={t("returnTitle", { name })} text={t("returnText")} action={reviewProfile} fields={{ ...version, decision: "CHANGES_REQUESTED" }} submit={t("return")}>
                  <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
                </ActionDialog>
                <ActionDialog
                  label={t("reject")}
                  look="quietDanger"
                  title={t("rejectTitle", { name })}
                  text={t("rejectText")}
                  action={reviewProfile}
                  fields={{ ...version, decision: "REJECTED" }}
                  submit={t("reject")}
                  submitLook="danger"
                >
                  <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
                </ActionDialog>
              </div>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
