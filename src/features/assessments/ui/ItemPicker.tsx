import { useTranslations } from "next-intl";
import Form from "next/form";
import Link from "next/link";
import { useId } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { SearchableSelect } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import type { BankList, BankQuery } from "@/features/bank";
import { cn } from "@/lib/utils";
import { editorHref } from "./editor-href";
import { PickList } from "./PickList";
import { control, linkButton, primaryButton } from "./styles";
import type { RunEditorAction } from "./use-editor-run";

const FILTER_FIELDS = ["grade", "topicId", "difficulty"] as const;

/**
 * The picker's content, shown in a dialog: the bank's search and filters (the same query as the
 * Bank Soal page, kept in the URL), one page of banked questions to check, and the form that adds
 * them to the chosen section.
 */
export function ItemPicker({
  assessmentId,
  basePath,
  sections,
  pickSectionId,
  query,
  list,
  added,
  pending,
  since,
  focusAfterAdd,
  locked,
  busy,
  run,
}: {
  assessmentId: string;
  basePath: string;
  sections: { id: string; title: string }[];
  pickSectionId: string;
  query: BankQuery;
  list: BankList;
  added: string[];
  pending: string[];
  since?: string;
  /** Takes focus after an add. */
  focusAfterAdd: string;
  locked: boolean;
  busy: boolean;
  run: RunEditorAction;
}) {
  const t = useTranslations("assessments");
  const tb = useTranslations("bank");
  const tf = useTranslations("bank.filters");
  const tr = useTranslations("review");
  const id = useId();
  const bankEmpty = list.facets.grades.length === 0;
  const any = { value: "", label: tf("all") };

  const items = list.items.map((item) => ({
    questionId: item.questionId,
    stemExcerptMd: item.stemExcerptMd,
    meta: [
      item.topicTitle,
      tr(`difficulty.${item.difficulty}`),
      // Adding it brings the rest of its set.
      item.stimulus ? t("picker.set") : "",
    ]
      .filter((part) => part !== "")
      .join(" · "),
    added: added.includes(item.questionId),
    pending: pending.includes(item.questionId),
  }));
  const pageHref = (page: number) =>
    editorHref(basePath, {
      pick: pickSectionId,
      query: { ...query, page },
      since,
    });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {bankEmpty ? (
        <p className="text-sm text-muted-foreground">{t("picker.emptyBank")}</p>
      ) : (
        <>
          <Form
            action={basePath}
            scroll={false}
            role="search"
            className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input type="hidden" name="pick" value={pickSectionId} />
            {since !== undefined && <input type="hidden" name="since" value={since} />}
            <div className="relative min-w-0 sm:col-span-2 lg:col-span-4">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                name="q"
                defaultValue={query.q ?? ""}
                maxLength={100}
                aria-label={tb("search.label")}
                placeholder={tb("search.placeholder")}
                className={cn(control, "pl-9")}
              />
            </div>
            <Filter label={tf("grade")} id={`${id}-grade`}>
              <Select
                id={`${id}-grade`}
                name="grade"
                defaultValue={String(query.grade ?? "")}
                options={[
                  any,
                  ...list.facets.grades.map((grade) => ({
                    value: String(grade),
                    label: tf("gradeOption", { grade }),
                  })),
                ]}
                className={control}
              />
            </Filter>
            <Filter label={tf("topic")} id={`${id}-topic`}>
              <SearchableSelect
                id={`${id}-topic`}
                name="topicId"
                defaultValue={query.topicId ?? ""}
                options={[
                  any,
                  ...list.facets.topics.map((topic) => ({
                    value: topic.id,
                    label: topic.title,
                  })),
                ]}
                className={control}
              />
            </Filter>
            <Filter label={tf("difficulty")} id={`${id}-difficulty`}>
              <Select
                id={`${id}-difficulty`}
                name="difficulty"
                defaultValue={query.difficulty ?? ""}
                options={[
                  any,
                  ...(["mudah", "sedang", "sulit"] as const).map((value) => ({
                    value,
                    label: tr(`difficulty.${value}`),
                  })),
                ]}
                className={control}
              />
            </Filter>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
              <button type="submit" className={primaryButton}>
                {tf("apply")}
              </button>
              {FILTER_FIELDS.some((key) => query[key] !== undefined) ||
              query.q !== undefined ? (
                <Link
                  href={editorHref(basePath, { pick: pickSectionId, since })}
                  scroll={false}
                  className={linkButton}
                >
                  {tf("reset")}
                </Link>
              ) : null}
            </div>
          </Form>

          {items.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("picker.none")}
            </p>
          ) : (
            <PickList
              // A new page or filter starts with nothing checked.
              key={`${String(list.page)}-${items.map((i) => i.questionId).join(",")}`}
              assessmentId={assessmentId}
              items={items}
              sections={sections}
              initialSectionId={pickSectionId}
              focusAfterAdd={focusAfterAdd}
              sticky
              locked={locked}
              busy={busy}
              run={run}
            />
          )}

          {list.pageCount > 1 && (
            <nav
              aria-label={t("picker.pageLabel")}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              {list.page > 1 ? (
                <Link
                  href={pageHref(list.page - 1)}
                  scroll={false}
                  rel="prev"
                  className={linkButton}
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  {t("picker.previous")}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-sm text-muted-foreground">
                {t("picker.page", { page: list.page, pageCount: list.pageCount })}
              </span>
              {list.page < list.pageCount ? (
                <Link
                  href={pageHref(list.page + 1)}
                  scroll={false}
                  rel="next"
                  className={linkButton}
                >
                  {t("picker.next")}
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function Filter({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}
