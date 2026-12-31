"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { AssessmentForm, type TemplateOption } from "./AssessmentForm";
import { primaryButton } from "./styles";

/** The "new assessment" button and the dialog with its form. Creating opens the editor. */
export function CreateAssessment({ templates }: { templates: TemplateOption[] }) {
  const t = useTranslations("assessments");
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDirty(false);
          setOpen(true);
        }}
        className={primaryButton}
      >
        <Plus aria-hidden="true" className="size-4" />
        {t("form.create")}
      </button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("list.newHeading")}
        confirmClose={dirty}
      >
        <AssessmentForm templates={templates} onDirtyChange={setDirty} />
      </Modal>
    </>
  );
}
