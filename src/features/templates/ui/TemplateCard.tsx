"use client";

import { FileText, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { primaryButton } from "@/features/materials/ui/styles";
import { TrashTemplateButton } from "@/features/trash/ui/TrashTemplateButton";
import { setDefaultTemplateAction } from "../actions/set-default-template";
import type { TemplateView } from "../schema/template";
import { TemplateForm } from "./TemplateForm";

const NEW = "new";
const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 font-heading text-sm font-semibold transition-colors duration-150 disabled:opacity-60";

/** The card when the templates could not be read: no form that could add a duplicate default. */
export function TemplateCardUnavailable() {
  const t = useTranslations("settings.templates");
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-card"
    >
      <h2 id={headingId} className="font-heading text-lg font-bold">
        {t("heading")}
      </h2>
      <p role="alert" className="text-sm text-destructive">
        {t("loadFailed")}
      </p>
    </section>
  );
}

/**
 * Settings > Templat dokumen (decision 7): the teacher's templates (the default one marked, each
 * with a move-to-trash button), and a dialog with the form and live letterhead preview to create
 * or change one. Takes plain data only, so it can sit under the server page.
 */
export function TemplateCard({ templates }: { templates: TemplateView[] }) {
  const t = useTranslations("settings.templates");
  const headingId = useId();
  const descriptionId = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [pending, startTransition] = useTransition();
  const template = templates.find((candidate) => candidate.id === editing) ?? null;
  // A template that left the list (moved to the trash) takes its open form with it.
  const open = editing === NEW || template !== null;

  function openForm(id: string) {
    setNotice("");
    setProblem("");
    setDirty(false);
    setEditing(id);
  }

  const onSaved = useCallback((message: string, templateId?: string) => {
    setProblem("");
    setNotice(message);
    // A new template stays open, now that it can take a logo.
    setEditing((current) => (current === NEW && templateId ? templateId : null));
  }, []);

  function makeDefault(templateId: string) {
    setNotice("");
    setProblem("");
    startTransition(async () => {
      const result = await setDefaultTemplateAction(templateId);
      if (result.ok) setNotice(t("defaultSaved"));
      else if (result.reason === "unauthenticated")
        setProblem(t("formErrors.unauthenticated"));
      else setProblem(t("setDefaultFailed"));
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      className="flex min-w-0 flex-col gap-5 rounded-lg border border-border bg-card p-5 shadow-card"
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={headingId} className="font-heading text-lg font-bold">
            {t("heading")}
          </h2>
          <button
            type="button"
            onClick={() => {
              openForm(NEW);
            }}
            className={primaryButton}
          >
            <Plus aria-hidden className="size-4" />
            {t("create")}
          </button>
        </div>
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {t("description")}
        </p>
      </div>

      {templates.length === 0 ? (
        <p className="text-sm">{t("empty")}</p>
      ) : (
        <ul aria-label={t("listLabel")} className="flex flex-col gap-2">
          {templates.map((template) => (
            <li
              key={template.id}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border p-3"
            >
              <FileText aria-hidden className="size-5 shrink-0 text-primary" />
              <div className="flex min-w-0 flex-1 basis-48 flex-col">
                <span className="font-heading text-sm font-semibold break-words">
                  {template.name}
                </span>
                <span className="text-sm break-words text-muted-foreground">
                  {template.schoolName}
                </span>
              </div>
              {template.isDefault ? (
                <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
                  {t("defaultBadge")}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    makeDefault(template.id);
                  }}
                  aria-label={t("makeDefault", { name: template.name })}
                  className={`${smallButtonClass} text-primary hover:bg-muted`}
                >
                  {t("makeDefaultShort")}
                </button>
              )}
              <button
                type="button"
                aria-label={t("edit", { name: template.name })}
                onClick={() => {
                  openForm(template.id);
                }}
                className={`${smallButtonClass} border border-border bg-card hover:bg-muted`}
              >
                {t("editShort")}
              </button>
              <TrashTemplateButton templateId={template.id} name={template.name} />
            </li>
          ))}
        </ul>
      )}

      {/* Always mounted (not display:none when empty) so the first notice is announced. */}
      <p role="status" className="text-sm text-muted-foreground">
        {notice}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}

      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
        title={editing === NEW ? t("newHeading") : t("editHeading")}
        confirmClose={dirty}
        className="sm:max-w-5xl"
      >
        <p role="status" className="mb-3 text-sm text-muted-foreground empty:mb-0">
          {notice}
        </p>
        <TemplateForm
          key={editing}
          template={template}
          onSaved={onSaved}
          onDirtyChange={setDirty}
        />
      </Modal>
    </section>
  );
}
