import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { GenerationForm } from "@/features/generation/ui/GenerationForm";
import { GradeSelector } from "@/features/curriculum/ui/GradeSelector";
import { GradeSwitchProvider } from "@/features/curriculum/ui/grade-switch";
import { TopicPicker } from "@/features/curriculum/ui/TopicPicker";
import { UnavailableNotice } from "@/features/curriculum/ui/UnavailableNotice";
import { assessmentReturnTo } from "@/lib/navigation/return-to";
import { getCurriculum } from "@/features/curriculum";
import { parsePickerParams } from "@/features/curriculum";
import { GRADES } from "@/lib/grades";
import { logger } from "@/lib/logger";
import { requireAllowedUser } from "@/features/auth";
import {
  dailyQuestionRemainder,
  listGenerationMaterials,
  parseCountParam,
  type GenerationMaterial,
} from "@/features/generation";
import { picturesAvailable } from "@/lib/ai/illustration";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.buatSoal") };
}

// The create-request action triggers the runner after its response, within this page's limit.
export const maxDuration = 300;

type SearchParams = Record<string, string | string[] | undefined>;

async function loadCatalogue() {
  try {
    const curriculum = getCurriculum();
    const [version, ...perGrade] = await Promise.all([
      curriculum.getActiveVersion(),
      ...GRADES.map((grade) => curriculum.listTopicsWithObjectives(grade)),
    ]);
    return { ok: true as const, version, topics: perGrade.flat() };
  } catch (error) {
    // Logged server-side only; the teacher sees a generic message.
    logger.error(
      { module: "generation", err: error },
      "generation: could not load the curriculum",
    );
    return { ok: false as const };
  }
}

// The teacher's materials for "Dari materi", read under RLS. A failure only hides the option.
async function loadMaterials(
  userId: string,
): Promise<{ materials: GenerationMaterial[]; truncated: boolean }> {
  try {
    return await runAsUser(getDb(), userId, (tx) => listGenerationMaterials(tx, userId));
  } catch (error) {
    logger.error(
      { module: "generation", err: error instanceof Error ? error.name : "unknown" },
      "generation: could not load the materials",
    );
    return { materials: [], truncated: false };
  }
}

// What is left of today's 30 questions, for the count step. A failure only hides the line (the
// server still refuses a request over the limit).
async function loadQuota(
  userId: string,
): Promise<{ limit: number; remaining: number } | null> {
  try {
    const { limit, remaining } = await dailyQuestionRemainder(
      getDb(),
      userId,
      new Date(),
    );
    return { limit, remaining };
  } catch (error) {
    logger.error(
      { module: "generation", err: error instanceof Error ? error.name : "unknown" },
      "generation: could not read the daily remainder",
    );
    return null;
  }
}

export default async function BuatSoalPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const t = await getTranslations();
  const raw = await searchParams;
  const user = await requireAllowedUser();
  const [catalogue, materials, quota] = await Promise.all([
    loadCatalogue(),
    loadMaterials(user.userId),
    loadQuota(user.userId),
  ]);
  const topics = catalogue.ok ? catalogue.topics : [];
  const params = parsePickerParams(raw, topics);
  // Opened from an assessment editor: the way back goes with the request to its status page.
  const returnTo = assessmentReturnTo(raw.returnTo) ?? undefined;
  const gradeTopics = topics.filter((topic) => topic.grade === params.grade);
  const available = GRADES.filter((grade) => topics.some((t) => t.grade === grade));
  // A topic's move to another grade also changes the grade shown: that is not "coming soon".
  const comingSoonGrade =
    params.requestedGrade !== null &&
    params.requestedGrade !== params.grade &&
    !available.includes(params.requestedGrade);

  const gradeSlot = (
    <>
      <GradeSelector
        selected={params.grade}
        // Without a catalogue the default stays: the notice below says what is wrong.
        available={available.length > 0 ? available : undefined}
      />
      {comingSoonGrade && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("buatSoal.gradeComingSoon", { grade: params.grade })}
        </p>
      )}
      {params.missingTopic && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("buatSoal.topicGone")}
        </p>
      )}
    </>
  );

  return (
    <PageContainer>
      <PageHeader title={t("nav.buatSoal")} description={t("generate.pageDescription")} />
      {!catalogue.ok || !catalogue.version || catalogue.topics.length === 0 ? (
        <div className="flex flex-col gap-4">
          {gradeSlot}
          <UnavailableNotice kind={catalogue.ok ? "empty" : "error"} />
        </div>
      ) : (
        <GradeSwitchProvider>
          <GenerationForm
            grade={params.grade}
            gradeSlot={gradeSlot}
            selectedTopic={params.topicKey}
            selectedCount={parseCountParam(raw.count)}
            selectedRows={{
              shortAnswer: parseCountParam(raw.isian) ?? 0,
              hitungan: parseCountParam(raw.hitungan) ?? 0,
              multiSelect: parseCountParam(raw.pgk) ?? 0,
              trueFalse: parseCountParam(raw.bs) ?? 0,
              agree: parseCountParam(raw.sesuai) ?? 0,
              essay: parseCountParam(raw.uraian) ?? 0,
              matching: parseCountParam(raw.jodoh) ?? 0,
              twoTier: parseCountParam(raw.beralasan) ?? 0,
            }}
            returnTo={returnTo}
            materials={materials.materials}
            materialsTruncated={materials.truncated}
            quota={quota}
            pictures={picturesAvailable()}
            topics={gradeTopics.map(({ stableKey, title, element }) => ({
              stableKey,
              title,
              element,
            }))}
          >
            <TopicPicker
              // Another grade starts with no element, topic or search.
              key={params.grade}
              topics={gradeTopics}
              version={catalogue.version}
              selectedKey={params.topicKey}
            />
          </GenerationForm>
        </GradeSwitchProvider>
      )}
    </PageContainer>
  );
}
