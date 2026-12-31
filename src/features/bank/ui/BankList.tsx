import { useFormatter, useLocale, useTimeZone, useTranslations } from "next-intl";
import Link from "next/link";
import { Archive, ChevronRight, Plus, SearchX } from "lucide-react";
import { QUESTION_KIND_ICONS } from "@/components/ui/question-kind-icons";
import { MathText } from "@/components/math/MathText";
import { CurriculumChip } from "@/components/curriculum/CurriculumChip";
import { VerificationBadge } from "@/features/review/ui/VerificationBadge";
import { isPassed } from "@/features/review/ui/status-meta";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import type { ViewMode } from "@/components/ui/view-mode";
import { formatBankDate } from "@/lib/format-date";
import { DEFAULT_TIMEZONE } from "@/lib/timezone-shared";
import type { BankListItem } from "@/features/bank/service/bank";
import { TrashQuestionButton } from "@/features/trash/ui/TrashQuestionButton";

// The questions of one set on this page go together, where its first one stands.
function setGroups(items: BankListItem[]): BankListItem[][] {
  const groups = new Map<string, BankListItem[]>();
  for (const item of items) {
    const key = item.stimulus?.id ?? item.questionId;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

const LINK_CLASS =
  "inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover";

const TAG_CLASS = "max-w-full rounded-md border bg-muted px-2 py-0.5 break-words";

// No items with a non-empty bank means the filters match nothing.
export function BankList({
  items,
  bankTotal,
  view = "card",
  resetHref,
}: {
  items: BankListItem[];
  bankTotal: number;
  view?: ViewMode;
  resetHref?: string;
}) {
  const t = useTranslations();
  const tTypes = useTranslations("generate.types");
  const viewer = { locale: useLocale(), timeZone: useTimeZone() ?? DEFAULT_TIMEZONE };
  if (items.length === 0 && bankTotal === 0) {
    return (
      <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
        >
          <Archive className="size-7" />
        </span>
        <p className="font-heading text-lg font-bold">{t("bank.empty")}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{t("bank.emptyHint")}</p>
        <Link href="/generate" className={LINK_CLASS}>
          <Plus aria-hidden="true" className="size-4" />
          {t("bank.emptyAction")}
        </Link>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
        >
          <SearchX className="size-7" />
        </span>
        <p className="font-heading text-lg font-bold">{t("bank.noMatch")}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{t("bank.noMatchHint")}</p>
        {resetHref && (
          <Link href={resetHref} className={LINK_CLASS}>
            {t("bank.noMatchAction")}
          </Link>
        )}
      </div>
    );
  }
  const card = (item: BankListItem) => (
    <li key={item.questionId} className="relative min-w-0">
      <Link
        href={`/question-bank/${item.questionId}`}
        className="flex h-full min-h-11 min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 pr-14 shadow-card transition-colors duration-150 hover:border-primary/40 hover:bg-accent/30"
      >
        <MathText
          // A blank line would use up the two lines before the question shows.
          text={item.stemExcerptMd.replace(/\s+/g, " ")}
          className="line-clamp-2 min-w-0 font-semibold break-words"
        />
        <ul className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <li className={TAG_CLASS}>{item.topicTitle}</li>
          {item.objectiveCode && (
            <li className="max-w-full">
              <CurriculumChip code={item.objectiveCode} />
            </li>
          )}
          <li className={TAG_CLASS}>
            <QuestionKind type={item.type} label={tTypes(item.type)} />
          </li>
          {item.level && <li className={TAG_CLASS}>{item.level.toUpperCase()}</li>}
          <li className={TAG_CLASS}>{t(`review.difficulty.${item.difficulty}`)}</li>
        </ul>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <VerificationBadge status={item.status} variant="card" />
            {t("bank.savedOn", { date: formatBankDate(item.bankedAt, viewer) })}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground"
          />
        </span>
      </Link>
      {/* The card's menu: outside the link, so it is its own control. */}
      <span className="absolute top-2 right-2">
        <TrashQuestionButton
          questionId={item.questionId}
          topic={item.topicTitle}
          compact
        />
      </span>
    </li>
  );
  if (view === "list") return <BankTable items={items} />;
  return (
    <ul className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      {setGroups(items).map((group) => {
        const cards = group.map((item) => card(item));
        const { stimulus } = group[0];
        if (!stimulus) return cards;
        return (
          <li key={stimulus.id} className="min-w-0 lg:col-span-2">
            <div
              role="group"
              aria-label={t("bank.set")}
              className="flex min-w-0 flex-col gap-3 rounded-lg border border-primary/30 bg-accent/30 p-3"
            >
              <p className="text-sm font-semibold text-muted-foreground">
                {t("bank.set")}
              </p>
              <MathText
                text={stimulus.excerptMd}
                className="block min-w-0 text-sm break-words"
              />
              <ul className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">{cards}</ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function QuestionKind({ type, label }: { type: BankListItem["type"]; label: string }) {
  const Icon = QUESTION_KIND_ICONS[type];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      {label}
    </span>
  );
}

function BankTable({ items }: { items: BankListItem[] }) {
  const t = useTranslations();
  const tTypes = useTranslations("generate.types");
  const format = useFormatter();
  const columns: DataColumn<BankListItem>[] = [
    {
      key: "question",
      header: t("bank.table.question"),
      primary: true,
      cell: (item) => (
        <Link
          href={`/question-bank/${item.questionId}`}
          className="flex min-h-11 min-w-0 flex-col justify-center underline-offset-4 hover:underline focus-visible:-outline-offset-2"
        >
          <span className="block truncate font-semibold">
            <MathText
              // One line: a display formula is set inline, and no break is kept.
              text={item.stemExcerptMd.replace(/\s+/g, " ").replaceAll("$$", "$")}
              className="whitespace-nowrap!"
            />
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {item.topicTitle}
          </span>
        </Link>
      ),
    },
    {
      key: "type",
      header: t("bank.table.type"),
      cell: (item) => <QuestionKind type={item.type} label={tTypes(item.type)} />,
    },
    {
      key: "level",
      header: t("bank.table.level"),
      cell: (item) =>
        [item.level?.toUpperCase(), t(`review.difficulty.${item.difficulty}`)]
          .filter(Boolean)
          .join(" · "),
    },
    {
      key: "status",
      header: t("bank.table.status"),
      cell: (item) =>
        isPassed(item.status) ? (
          t("bank.table.passed")
        ) : (
          <VerificationBadge status={item.status} variant="card" />
        ),
    },
    {
      key: "saved",
      header: t("bank.table.saved"),
      cell: (item) =>
        format.dateTime(new Date(item.bankedAt), {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
    },
  ];
  return (
    <DataTable
      label={t("bank.heading")}
      columns={columns}
      rows={items}
      rowKey={(item) => item.questionId}
      actions={{
        header: t("bank.table.actions"),
        cell: (item) => (
          <TrashQuestionButton
            questionId={item.questionId}
            topic={item.topicTitle}
            compact
          />
        ),
      }}
      groupOf={({ stimulus }) =>
        stimulus && {
          key: stimulus.id,
          heading: (
            <span className="flex min-w-0 flex-col">
              <span className="text-muted-foreground">{t("bank.set")}</span>
              <MathText text={stimulus.excerptMd} className="min-w-0 break-words" />
            </span>
          ),
        }
      }
    />
  );
}
