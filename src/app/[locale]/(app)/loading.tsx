import { useTranslations } from "next-intl";

/** Shown at once when a page takes a moment, so a press always has an answer. */
export default function Loading() {
  const t = useTranslations("ui");
  return (
    <div role="status" className="mx-auto w-full max-w-6xl px-5 pt-10 sm:px-8">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden className="animate-pulse motion-reduce:animate-none">
        <div className="h-11 w-64 max-w-full rounded-plate bg-line" />
        <div className="mt-10 grid gap-5">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center gap-5 border-t border-line pt-5">
              <div className="h-11 w-13 rounded-plate bg-line" />
              <div className="grid flex-1 gap-2.5">
                <div className="h-5 w-3/5 rounded-plate bg-line" />
                <div className="h-4 w-2/5 rounded-plate bg-line" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
