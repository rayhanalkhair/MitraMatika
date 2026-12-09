import { useTranslations } from "next-intl";
import { QuickAction } from "./QuickAction";

const STEPS = ["generate", "review", "compose"] as const;

// Before the first request: the three steps of the app and the one button that starts them.
export function FirstRun() {
  const t = useTranslations("beranda.welcome");
  return (
    <section
      aria-labelledby="first-run-heading"
      className="flex max-w-2xl min-w-0 flex-col gap-4 rounded-lg border bg-card p-5 shadow-card"
    >
      <h2 id="first-run-heading" className="font-heading text-lg font-bold">
        {t("heading")}
      </h2>
      <ol className="flex flex-col gap-3">
        {STEPS.map((step, index) => (
          <li key={step} className="flex items-baseline gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
            >
              {index + 1}
            </span>
            <span className="min-w-0">{t(`steps.${step}`)}</span>
          </li>
        ))}
      </ol>
      <QuickAction first />
    </section>
  );
}
