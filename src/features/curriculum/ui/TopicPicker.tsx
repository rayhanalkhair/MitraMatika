"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import {
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useFormContext, type UseFormReturn } from "react-hook-form";
import { MaterialTopicContext } from "@/features/generation/ui/material-topic-context";
import { TopicErrorContext } from "@/features/generation/ui/topic-error-context";
import {
  filterTopics,
  groupByElement,
  pickerHref,
} from "@/features/curriculum/service/picker";
import type {
  CurriculumVersion,
  TopicWithObjectives,
} from "@/features/curriculum/service/repository";
import { useGradeSwitch } from "@/features/curriculum/ui/grade-switch";
import { DEFAULT_GRADE } from "@/lib/grades";

// One quiet colour per curriculum element, the same in every grade: a dot beside its heading,
// never the only cue.
const ELEMENT_DOTS: Partial<Record<string, string>> = {
  bilangan: "bg-chart-1",
  aljabar: "bg-chart-2",
  pengukuran: "bg-chart-3",
  geometri: "bg-chart-4",
  "data-peluang": "bg-chart-5",
};
const dotOf = (code: string) => ELEMENT_DOTS[code] ?? "bg-muted-foreground";

// The part of an enclosing form this picker fills in.
interface TopicFormValues {
  topic: string;
}

interface Props {
  topics: TopicWithObjectives[];
  version: CurriculumVersion;
  selectedKey: string | null;
}

export function TopicPicker({ topics, version, selectedKey }: Props) {
  const t = useTranslations("buatSoal");
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Another grade is loading: these topics are the old one's, and choosing one would go back.
  const switching = useGradeSwitch()?.switching ?? false;
  // One grade's topics are listed.
  const grade = topics[0]?.grade ?? DEFAULT_GRADE;
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(selectedKey);
  // The URL is the source of truth: when the prop changes while mounted (nav link, back/forward),
  // resync during render. Local state still shows a click immediately.
  const [seenKey, setSeenKey] = useState<string | null>(selectedKey);
  const elementOf = (key: string | null) =>
    topics.find((topic) => topic.stableKey === key)?.element.code ?? null;
  // The Elemen whose topics are listed: the teacher's choice, moved only when the topic changes.
  const [element, setElement] = useState(() => elementOf(selectedKey));
  if (seenKey !== selectedKey) {
    setSeenKey(selectedKey);
    setSelected(selectedKey);
  }
  const material = useContext(MaterialTopicContext);
  const shown = material ? material.topicKey : selected;
  const [seenShown, setSeenShown] = useState(shown);
  if (seenShown !== shown) {
    setSeenShown(shown);
    setElement((current) => elementOf(shown) ?? current);
  }
  const errorId = useContext(TopicErrorContext);
  // Inside the generation form (React Hook Form) the choice is also the form's `topic` value, so
  // the browser check sees it; outside a form the picker works alone. Validated live only after a
  // submit, like every other field.
  // useFormContext is typed non-null but returns null outside a FormProvider, so widen it.
  const form = useFormContext<TopicFormValues>() as UseFormReturn<TopicFormValues> | null;
  function setFormTopic(key: string | null) {
    form?.setValue("topic", key ?? "", { shouldValidate: form.formState.isSubmitted });
  }
  // The shown topic changed while mounted: the URL (nav link, back/forward, the page catching up
  // with a choice) or the material.
  const syncFormTopic = useEffectEvent(setFormTopic);
  useEffect(() => {
    syncFormTopic(shown);
  }, [shown]);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLFieldSetElement>(null);
  const chosenCardRef = useRef<HTMLButtonElement>(null);

  const visible = useMemo(() => filterTopics(topics, query), [topics, query]);
  const elements = useMemo(() => groupByElement(topics), [topics]);
  const selectedTopic = topics.find((t) => t.stableKey === shown) ?? null;
  // The shortest title of this grade, so the hint fits the box.
  const example = topics
    .map((topic) => topic.title)
    .reduce(
      (short, title) => (title.length < short.length ? title : short),
      topics[0]?.title ?? "",
    );
  const trimmed = query.trim();
  const searching = trimmed !== "";
  // A search looks across every Elemen; without one, only the chosen Elemen's topics show.
  const groups = searching
    ? groupByElement(visible)
    : elements.filter((group) => group.element.code === element);

  function clearSelection() {
    select(null);
    // The clear button unmounts: hand focus to the first visible topic, else the search box.
    const firstRadio =
      listRef.current?.querySelector<HTMLInputElement>('input[type="radio"]');
    (firstRadio ?? searchRef.current)?.focus();
  }

  function clearSearch() {
    setQuery("");
    searchRef.current?.focus();
  }

  function select(key: string | null) {
    setElement((current) => elementOf(key) ?? current);
    if (material) {
      material.choose(key);
      setFormTopic(key);
      return;
    }
    setSelected(key);
    setFormTopic(key);
    startTransition(() => {
      router.replace(pickerHref(grade, key), { scroll: false });
    });
  }

  return (
    <div>
      {/* Outside the inert list, and always there, so a screen reader announces it. */}
      <p aria-live="polite" className="text-sm font-medium not-empty:mb-4">
        {switching ? t("loadingTopics") : null}
      </p>
      <div
        className={`flex flex-col gap-6 ${switching ? "opacity-60" : ""}`}
        aria-busy={switching}
        inert={switching}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="search-topic" className="font-heading text-sm font-semibold">
            {t("searchLabel")}
          </label>
          <div className="flex gap-2">
            <input
              id="search-topic"
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              onKeyDown={(event) => {
                // The picker sits inside the generation form: Enter must not submit it.
                if (event.key === "Enter") event.preventDefault();
              }}
              placeholder={t("searchPlaceholder", { example })}
              autoComplete="off"
              className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base transition-colors duration-150 placeholder:text-muted-foreground"
            />
            {trimmed !== "" && (
              <button
                type="button"
                onClick={clearSearch}
                className="min-h-11 shrink-0 rounded-lg border border-input bg-card px-3 text-sm font-medium transition-colors duration-150 hover:bg-secondary"
              >
                {t("clearSearch")}
              </button>
            )}
          </div>
          <p role="status" className="text-sm break-words text-muted-foreground">
            {!searching
              ? ""
              : visible.length === 0
                ? t("noMatch", { query: trimmed })
                : t("resultCount", { count: visible.length })}
          </p>
        </div>

        {/* Visible radios come and go with the search filter, so the choice is posted from state. */}
        <input type="hidden" name="topic" value={shown ?? ""} />
        <fieldset
          ref={listRef}
          aria-describedby={errorId}
          // The form's focus moves here after a failed submit (a radio cannot carry aria-invalid).
          data-invalid={errorId ? "true" : undefined}
          className="flex flex-col gap-6"
        >
          <legend className="sr-only">{t("topicsLegend")}</legend>
          {!searching && (
            <div
              role="group"
              aria-label={t("elementsLegend")}
              // Two cards a row only where each keeps its longest name whole.
              className="grid grid-cols-[repeat(auto-fill,minmax(9.75rem,1fr))] gap-2 lg:grid-cols-3"
            >
              {elements.map((group) => {
                const chosen = group.element.code === element;
                return (
                  <button
                    key={group.element.code}
                    ref={chosen ? chosenCardRef : undefined}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => {
                      setElement(group.element.code);
                    }}
                    className={`flex min-h-16 flex-col items-start justify-center gap-1 rounded-lg border p-2 text-left transition-colors duration-150 sm:p-3 ${
                      chosen
                        ? "border-primary bg-accent ring-2 ring-primary"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    <span className="flex w-full items-center gap-2 font-heading font-semibold">
                      <span
                        aria-hidden="true"
                        className={`size-2.5 shrink-0 rounded-full ${dotOf(group.element.code)}`}
                      />
                      <span className="min-w-0 flex-1 break-words">
                        {group.element.name}
                      </span>
                      {chosen && <Check aria-hidden="true" className="size-4 shrink-0" />}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t("topicCount", { count: group.topics.length })}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className={searching ? "grid gap-6 lg:grid-cols-2" : "flex flex-col"}>
            {groups.map((group) => (
              <div key={group.element.code}>
                <h4 className="mb-2 flex items-center gap-2 font-heading text-base font-bold">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${dotOf(group.element.code)}`}
                  />
                  {group.element.name}
                </h4>
                <ul
                  className={
                    searching ? "flex flex-col gap-3" : "grid gap-3 lg:grid-cols-2"
                  }
                >
                  {group.topics.map((topic) => {
                    const inputId = `topic-${topic.stableKey}`;
                    return (
                      <li
                        key={topic.stableKey}
                        className={`rounded-lg border p-3 transition-colors duration-150 ${
                          shown === topic.stableKey
                            ? "border-primary bg-accent ring-2 ring-primary"
                            : "border-border bg-card hover:border-primary/40"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="topic-choice"
                            id={inputId}
                            value={topic.stableKey}
                            checked={shown === topic.stableKey}
                            onChange={() => {
                              select(topic.stableKey);
                            }}
                            className="mt-1 size-5 shrink-0 accent-primary"
                          />
                          <label
                            htmlFor={inputId}
                            className="flex min-h-11 flex-1 flex-col gap-1"
                          >
                            <span className="font-heading font-semibold">
                              {topic.title}
                            </span>
                            <span className="line-clamp-2 text-sm text-muted-foreground">
                              {topic.scopeNotes}
                            </span>
                          </label>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {!searching && (
                  <button
                    type="button"
                    onClick={() => {
                      chosenCardRef.current?.focus();
                    }}
                    className="mt-2 min-h-11 rounded-lg px-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {t("changeElement")}
                  </button>
                )}
              </div>
            ))}
          </div>
        </fieldset>

        <section
          aria-labelledby="selected-topic"
          aria-live="polite"
          className="flex flex-col gap-2 rounded-lg border border-accent bg-accent/50 p-5"
        >
          <h4 id="selected-topic" className="font-heading text-base font-bold">
            {t("selectedHeading")}
          </h4>
          {selectedTopic ? (
            <div className="flex flex-col gap-2">
              <h5 className="font-heading font-semibold">{selectedTopic.title}</h5>
              <p className="text-sm text-muted-foreground">
                {t("selectedElement")}: {selectedTopic.element.name}
              </p>
              <ul className="list-disc pl-5 text-sm">
                {selectedTopic.objectives.map((objective) => (
                  <li key={objective.id}>
                    <span className="font-medium">{objective.code}</span> {objective.text}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={clearSelection}
                className="min-h-11 self-start rounded-lg border border-input bg-card px-3 text-sm font-medium transition-colors duration-150 hover:bg-secondary"
              >
                {t("clearSelection")}
              </button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("nothingSelected")}</p>
          )}
        </section>

        <p className="text-sm text-muted-foreground">
          {t("sourcePrefix")} {version.sourceTitle}, {t("versionWord")} {version.code}.{" "}
          <a
            href={version.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline underline-offset-4"
          >
            {t("openSource")}
            <span aria-hidden="true"> ↗</span>
            <span className="sr-only"> {t("opensInNewTab")}</span>
          </a>
        </p>
      </div>
    </div>
  );
}
