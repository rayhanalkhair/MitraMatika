// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import type { ReviewQuestion } from "../service/review";
import { VersionCompare } from "./VersionCompare";

afterEach(cleanup);

const version = (versionNo: number, correctLabel: "A" | "B"): ReviewQuestion => ({
  type: "multiple_choice",
  questionId: "q1",
  versionId: `v${String(versionNo)}`,
  versionNo,
  rowVersion: 1,
  decision: "draft",
  override: false,
  banked: false,
  difficulty: "sedang",
  stemMd: `Soal versi ${String(versionNo)}`,
  options: [
    { label: "A", textMd: "3" },
    { label: "B", textMd: "4" },
    { label: "C", textMd: "5" },
    { label: "D", textMd: "6" },
  ],
  correctLabel,
  answerDisplayMd: "4",
  explanationMd: "Jumlahkan.",
  steps: [],
  sources: [],
  verification: {
    status: "terverifikasi",
    checked: true,
    checks: [],
    crossCheck: "agree",
    regenerated: false,
    regenerationFailed: false,
  },
});

describe("VersionCompare", () => {
  it("shows both versions, each with its options and key, and offers keep or restore", () => {
    const onKeep = vi.fn();
    const onRestore = vi.fn();
    renderWithIntl(
      <VersionCompare
        previous={version(1, "A")}
        current={version(2, "B")}
        onKeep={onKeep}
        onRestore={onRestore}
        restoring={false}
      />,
    );
    const lists = screen.getAllByRole("list", { name: "Pilihan jawaban" });
    expect(lists).toHaveLength(2);
    const keys = screen
      .getAllByText("Kunci jawaban")
      .map((node) => node.closest("li")?.textContent);
    expect(keys).toEqual(["A.3Kunci jawaban", "B.4Kunci jawaban"]);
    const [keep, restore] = screen.getAllByRole("button");
    fireEvent.click(keep);
    fireEvent.click(restore);
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onRestore).toHaveBeenCalledTimes(1);
  });
});
