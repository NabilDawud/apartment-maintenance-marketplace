import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminHome } from "@/components/home/admin";
import { OwnerHome } from "@/components/home/owner";
import { TenantHome } from "@/components/home/tenant";
import { WorkerHome } from "@/components/home/worker";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("home"))("title") };
}

const homes = { OWNER: OwnerHome, TENANT: TenantHome, WORKER: WorkerHome, SUPER_ADMIN: AdminHome };

export default async function HomePage() {
  const viewer = await requireViewer();
  const Home = homes[viewer.role];
  return <Home viewer={viewer} />;
}
