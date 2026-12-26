import { useTranslations } from "next-intl";
import { limits } from "@/domain/limits";
import { CheckField, SelectField, TextArea, TextField } from "../ui/fields";

type Building = { name: string; address: string; area: string; regionId: string | null; canManageUnitRequests: boolean };

/** The fields of a building. New buildings can get their units at once. */
export function BuildingFields({ building, regions }: { building?: Building; regions: { value: string; label: string }[] }) {
  const t = useTranslations("properties");
  return (
    <>
      <TextField name="name" label={t("name")} maxLength={limits.buildingName} defaultValue={building?.name} />
      <TextField name="address" label={t("address")} hint={t("addressHint")} maxLength={limits.address} defaultValue={building?.address} />
      <TextField name="area" label={t("area")} hint={t("areaHint")} maxLength={limits.area} defaultValue={building?.area} />
      <SelectField name="regionId" label={t("region")} hint={t("regionHint")} options={regions} defaultValue={building?.regionId ?? ""} placeholder />
      {!building && <TextArea name="labels" label={t("labels")} hint={t("labelsHint")} optional rows={2} maxLength={2000} />}
      <CheckField name="canManageUnitRequests" label={t("manage")} hint={t("manageHint")} defaultChecked={building?.canManageUnitRequests} />
    </>
  );
}

export function UnitTypeAndFloor({ type = "APARTMENT", floor = "" }: { type?: "APARTMENT" | "SHOP"; floor?: string | null }) {
  const t = useTranslations("properties");
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <SelectField name="type" label={t("type")} defaultValue={type} options={(["APARTMENT", "SHOP"] as const).map((value) => ({ value, label: t(value) }))} />
      <TextField name="floor" label={t("floor")} optional maxLength={limits.floor} defaultValue={floor ?? ""} />
    </div>
  );
}
