import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OwnerProperties } from "@/components/properties/owner-properties";
import { TenantProperties } from "@/components/properties/tenant-properties";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const [viewer, t] = await Promise.all([requireViewer("OWNER", "TENANT"), getTranslations("properties")]);
  return { title: t(viewer.role === "TENANT" ? "tenantTitle" : "title") };
}

export default async function PropertiesPage() {
  const viewer = await requireViewer("OWNER", "TENANT");
  return viewer.role === "TENANT" ? <TenantProperties viewer={viewer} /> : <OwnerProperties viewer={viewer} />;
}
