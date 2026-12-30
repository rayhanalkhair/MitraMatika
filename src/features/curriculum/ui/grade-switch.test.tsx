// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, use, useState } from "react";
import { renderWithIntl } from "@/test/intl";
import type { CurriculumVersion } from "@/features/curriculum/service/repository";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

import { GradeSwitchProvider } from "./grade-switch";
import { GradeSelector } from "./GradeSelector";
import { TopicPicker } from "./TopicPicker";

const version: CurriculumVersion = {
  id: "v",
  code: "v1",
  title: "Kurikulum",
  sourceTitle: "Sumber",
  sourceUrl: "https://example.test/cp",
  decreeRef: null,
  publishedOn: "2025-07-16",
  retrievedOn: "2026-09-23",
};

afterEach(cleanup);

// The new grade's page never arrives: the navigation stays in progress, as on a slow line.
const never = new Promise<never>(() => undefined);
function Page({ waiting }: { waiting: boolean }) {
  if (waiting) use(never);
  return null;
}

function Harness() {
  const [waiting, setWaiting] = useState(false);
  replace.mockImplementation(() => {
    setWaiting(true);
  });
  return (
    <GradeSwitchProvider>
      <GradeSelector selected={8} available={[7, 8]} />
      <TopicPicker
        topics={[
          {
            id: "t",
            stableKey: "pangkat",
            grade: 8,
            title: "Bilangan Berpangkat",
            scopeNotes: "Catatan",
            sortOrder: 1,
            sourceRef: "ref",
            element: { code: "bilangan", name: "Bilangan" },
            objectives: [],
          },
        ]}
        version={version}
        selectedKey="pangkat"
      />
      <Suspense>
        <Page waiting={waiting} />
      </Suspense>
    </GradeSwitchProvider>
  );
}

describe("choosing another grade while its topics load", () => {
  it("says so, marks the old topics busy and makes them unusable", async () => {
    renderWithIntl(<Harness />);
    const topics = () => screen.getByRole("searchbox").closest("[aria-busy]")!;
    expect(screen.queryByText("Memuat topik…")).toBeNull();
    expect(topics().getAttribute("aria-busy")).toBe("false");
    expect(topics().hasAttribute("inert")).toBe(false);

    await userEvent.click(screen.getByText("Kelas 7"));

    // Inside the inert list a screen reader would never hear it.
    const loading = screen.getByText("Memuat topik…");
    expect(loading.getAttribute("aria-live")).toBe("polite");
    expect(loading.closest("[inert]")).toBeNull();
    expect(topics().getAttribute("aria-busy")).toBe("true");
    expect(topics().hasAttribute("inert")).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Kelas 7/ }).checked).toBe(
      true,
    );
  });
});
