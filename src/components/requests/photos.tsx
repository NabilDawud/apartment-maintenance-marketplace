import { useTranslations } from "next-intl";
import { limits } from "@/domain/limits";
import { MAX_PHOTOS } from "@/domain/photos";
import { addPhotos, removePhoto } from "@/server/actions/requests";
import { takePhotoDown } from "@/server/actions/people";
import type { PhotoDetails } from "@/server/queries/photos";
import { ActionDialog } from "../ui/dialog";
import { TextArea } from "../ui/fields";
import { PhotoField } from "../ui/photo-field";
import { PhotoButton } from "./photo-button";

type Props = {
  photos: PhotoDetails[];
  /** Who can delete one: the person who reported the problem, or an administrator with a reason. */
  remove?: "reporter" | "administrator" | null;
  /** The owner reads which ones workers don't see at the moment. */
  marksHidden?: boolean;
};

/** The photos of a problem. */
export function Photos({ photos, remove, marksHidden }: Props) {
  const t = useTranslations("request");
  const ui = useTranslations("ui");
  if (!photos.length) return null;
  return (
    <ul className="mt-5 grid max-w-prose grid-cols-2 gap-4 sm:grid-cols-3">
      {photos.map((photo, index) => {
        const number = { number: index + 1 };
        const look = { className: "-ms-2", label: t("photoRemove", number), look: "quietDanger", title: t("photoRemoveTitle", number), fields: { photoId: photo.id }, submit: t("photoRemove", number), submitLook: "danger" } as const;
        return (
          <li key={photo.id} className="min-w-0">
            <PhotoButton photo={{ id: photo.id, width: photo.width, height: photo.height }} name={ui("photo", number)} open={ui("photoOpen", number)} />
            {marksHidden && !photo.forWorkers && <p className="mt-1.5 text-sm text-muted">{t("photoNotForWorkers")}</p>}
            {remove === "reporter" && <ActionDialog {...look} text={t("photoRemoveText")} action={removePhoto} />}
            {remove === "administrator" && (
              <ActionDialog {...look} text={t("photoTakeDownText")} action={takePhotoDown}>
                <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
              </ActionDialog>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** For whoever reported the problem, until workers are asked. */
export function AddPhotos({ requestId, present, hint }: { requestId: string; present: number; hint: string }) {
  const t = useTranslations("request");
  return (
    <ActionDialog className="mt-3 -ms-2" label={t("photosAdd")} look="quiet" title={t("photosAdd")} action={addPhotos} fields={{ requestId }} submit={t("photosSave")}>
      <PhotoField name="photos" label={t("photos")} hint={hint} max={MAX_PHOTOS - present} required />
    </ActionDialog>
  );
}
