import { AirVent, Microwave, PaintRoller, PlugZap, Droplets, Wrench, type LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = {
  PLUMBING: Droplets,
  ELECTRICAL: PlugZap,
  HVAC: AirVent,
  PAINTING: PaintRoller,
  APPLIANCES: Microwave,
};

/** The picture of a trade. Trades added later get a wrench. */
export function CategoryIcon({ code, className = "size-6" }: { code: string; className?: string }) {
  const Icon = icons[code] ?? Wrench;
  return <Icon aria-hidden className={`shrink-0 ${className}`} strokeWidth={1.75} />;
}
