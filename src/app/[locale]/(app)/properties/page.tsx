import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OwnerProperties } from "@/components/properties/owner-properties";
import { TenantProperties } from "@/components/properties/tenant-properties";
import { hasSeveralUnits } from "@/server/queries/properties";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const [viewer, t] = await Promise.all([requireViewer("OWNER", "TENANT"), getTranslations("properties")]);
  return { title: t(viewer.role === "OWNER" ? "title" : (await hasSeveralUnits(viewer)) ? "tenantTitleMany" : "tenantTitle") };
}

export default async function PropertiesPage() {
  const viewer = await requireViewer("OWNER", "TENANT");
  return viewer.role === "TENANT" ? <TenantProperties viewer={viewer} /> : <OwnerProperties viewer={viewer} />;
}
