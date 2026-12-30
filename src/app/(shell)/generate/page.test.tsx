// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithIntl } from "@/test/intl";

const state = vi.hoisted<{
  grades: number[];
  form: {
    grade?: number;
    topics?: { stableKey: string }[];
    selectedTopic?: string | null;
  };
}>(() => ({ grades: [8], form: {} }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/features/auth", () => ({
  requireAllowedUser: () => Promise.resolve({ userId: "u1" }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: () => Promise.resolve({ materials: [], truncated: false }),
}));
vi.mock("@/features/curriculum", async () => ({
  parsePickerParams: (await import("@/features/curriculum/service/picker"))
    .parsePickerParams,
  getCurriculum: () => ({
    getActiveVersion: () => Promise.resolve({ id: "v" }),
    listTopicsWithObjectives: (grade: number) =>
      Promise.resolve(
        state.grades.includes(grade)
          ? [{ stableKey: `topik-${String(grade)}`, grade }]
          : [],
      ),
  }),
}));
vi.mock("@/features/generation", () => ({
  dailyQuestionRemainder: () => Promise.resolve({ limit: 30, remaining: 30 }),
  listGenerationMaterials: vi.fn(),
  parseCountParam: () => null,
}));
vi.mock("@/features/generation/ui/GenerationForm", () => ({
  GenerationForm: (props: {
    grade: number;
    topics: { stableKey: string }[];
    gradeSlot: ReactNode;
  }) => {
    state.form = props;
    return props.gradeSlot;
  },
}));

import BuatSoalPage from "./page";

afterEach(cleanup);

const open = async (grade?: string, topic?: string) => {
  renderWithIntl(
    await BuatSoalPage({
      searchParams: Promise.resolve({
        ...(grade ? { grade } : {}),
        ...(topic ? { topic } : {}),
      }),
    }),
  );
};
const disabled = () =>
  screen.getAllByRole<HTMLInputElement>("radio").map((radio) => radio.disabled);
const notice = () => screen.queryByRole("status")?.textContent ?? null;

describe("Buat Soal grades", () => {
  it("offers only Kelas 8 while the list has no other grade", async () => {
    state.grades = [8];
    await open("7");
    expect(disabled()).toEqual([true, false, true]);
    expect(state.form.grade).toBe(8);
    expect(notice()).toBe("Kelas ini segera hadir. Menampilkan topik Kelas 8.");
  });

  it("offers every grade the list has topics for, and shows that grade's topics", async () => {
    state.grades = [7, 8, 9];
    await open("9");
    expect(disabled()).toEqual([false, false, false]);
    expect(state.form.grade).toBe(9);
    expect(state.form.topics).toEqual([
      expect.objectContaining({ stableKey: "topik-9" }),
    ]);
    expect(notice()).toBeNull();
  });

  it("names the grade shown in the notice", async () => {
    state.grades = [7];
    await open("9");
    expect(state.form.grade).toBe(7);
    expect(notice()).toBe("Kelas ini segera hadir. Menampilkan topik Kelas 7.");
  });

  it("opens the grade that now has the topic of an old link, without a notice", async () => {
    state.grades = [7, 8, 9];
    await open("8", "topik-9");
    expect(state.form.grade).toBe(9);
    expect(state.form.selectedTopic).toBe("topik-9");
    expect(notice()).toBeNull();
  });

  it("says in one line that a topic is no longer in the list", async () => {
    state.grades = [7, 8, 9];
    await open("8", "topik-lama");
    expect(state.form.grade).toBe(8);
    expect(state.form.selectedTopic).toBeNull();
    expect(notice()).toBe(
      "Topik di tautan ini sudah tidak ada di daftar. Pilih topik lain.",
    );
  });
});
