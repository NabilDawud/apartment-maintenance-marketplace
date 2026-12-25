import type { Role } from "@prisma/client";
import { Building2, DoorOpen, HardHat, UserRoundCheck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PersonRow } from "@/server/queries/people";
import { Row } from "../ui/rows";

const icons: Record<Role, LucideIcon> = { TENANT: DoorOpen, OWNER: Building2, WORKER: HardHat, SUPER_ADMIN: UserRoundCheck };

function RoleMark({ role }: { role: Role }) {
  const Icon = icons[role];
  return (
    <span className="plate">
      <Icon aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
    </span>
  );
}

export function PersonRows({ rows }: { rows: PersonRow[] }) {
  const t = useTranslations();
  return rows.map(({ id, name, email, role, isActive, workerStatus }) => (
    <Row
      key={id}
      href={`/people/${id}`}
      mark={<RoleMark role={role} />}
      title={name}
      place={<bdi className="wrap-anywhere">{email}</bdi>}
      step={
        <span className="flex flex-wrap gap-x-6">
          <span>{t(`roles.${role}`)}</span>
          {!isActive && <span className="font-medium text-bad">{t("people.off")}</span>}
          {workerStatus === "SUSPENDED" && <span className="font-medium text-bad">{t("profile.SUSPENDED")}</span>}
        </span>
      }
    />
  ));
}
