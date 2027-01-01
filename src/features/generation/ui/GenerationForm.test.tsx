// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { renderWithIntl } from "@/test/intl";
import { useContext, useState } from "react";
import userEvent from "@testing-library/user-event";
import type { MaterialTopicResult } from "@/features/generation/actions/find-material-topic";
import type { GenerationFormState } from "@/features/generation/schema/form-state";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";

const actionMock = vi.hoisted(() => ({
  fn: vi.fn<
    (previous: GenerationFormState, data: FormData) => Promise<GenerationFormState>
  >(() => Promise.resolve({})),
}));
vi.mock("@/features/generation/actions/create-request", () => ({
  createGenerationRequestAction: actionMock.fn,
}));

const lookupMock = vi.hoisted(() => ({
  fn: vi.fn<(selection: unknown) => Promise<MaterialTopicResult>>(),
}));
vi.mock("@/features/generation/actions/find-material-topic", () => ({
  findMaterialTopicAction: lookupMock.fn,
}));

const routerMock = vi.hoisted(() => ({
  replaced: false,
  replace: vi.fn<(href: string) => void>(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: (href: string) => {
      routerMock.replaced = true;
      routerMock.replace(href);
    },
  }),
}));

import { TopicPicker } from "@/features/curriculum/ui/TopicPicker";
import { chooseOption } from "@/test/select";
import { GenerationForm } from "./GenerationForm";
import { GradeSelector } from "@/features/curriculum/ui/GradeSelector";
import { TopicErrorContext } from "./topic-error-context";

beforeEach(() => {
  actionMock.fn.mockClear();
  lookupMock.fn.mockReset();
  lookupMock.fn.mockResolvedValue({
    ok: true,
    topic: { stableKey: "spldv", title: "SPLDV", element: "Aljabar" },
  });
  routerMock.replaced = false;
});
afterEach(cleanup);

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
// The topic lookup of "Dari materi" has answered.
const topicSettled = () =>
  waitFor(() => {
    expect(screen.queryByText("Mencari topik…")).toBeNull();
  });
const toQuestions = async () => {
  await topicSettled();
  await press("Lanjut ke Soal");
};
async function addKind(name: string) {
  await press("Tambah jenis soal");
  await userEvent.click(await screen.findByRole("menuitem", { name }));
}
const toSummary = () => press("Lanjut ke Ringkasan");
// From step 1: through the steps to the summary, then the request.
async function send() {
  if (screen.queryByRole("button", { name: "Lanjut ke Soal" })) await toQuestions();
  if (screen.queryByRole("button", { name: "Lanjut ke Ringkasan" })) await toSummary();
  if (screen.queryByRole("button", { name: "Buat soal" })) await press("Buat soal");
}

// Presses "Kurangi Pilihan ganda" `times` times.
async function fewer(times: number) {
  for (let i = 0; i < times; i += 1) {
    await userEvent.click(screen.getByRole("button", { name: "Kurangi Pilihan ganda" }));
  }
}

describe("GenerationForm", () => {
  it("renders its children, the quantity and difficulty groups and the submit button", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv">
        <div data-testid="picker">picker</div>
      </GenerationForm>,
    );
    await toQuestions();
    expect(screen.getByTestId("picker")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Jumlah soal" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Tingkat kesulitan" })).toBeTruthy();
    await toSummary();
    expect(screen.getByRole("button", { name: "Buat soal" })).toBeTruthy();
  });

  it("defaults to 5 questions and sedang", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    expect(screen.getByText("Total 5 soal")).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Sedang" }).checked).toBe(
      true,
    );
  });

  it("offers a stepper per question type and the three difficulties", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    expect(screen.getByRole("group", { name: "Pilihan ganda" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Pilihan ganda" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kurangi Pilihan ganda" })).toBeTruthy();
    for (const label of ["Mudah", "Sedang", "Sulit"]) {
      expect(screen.getByRole("radio", { name: label })).toBeTruthy();
    }
  });

  it("posts the isian singkat and hitungan rows beside the total", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await userEvent.click(screen.getByRole("button", { name: "Tambah Isian singkat" }));
    await userEvent.click(screen.getByRole("button", { name: "Tambah Isian singkat" }));
    await addKind("Hitungan");
    expect(screen.getByText("Total 8 soal")).toBeTruthy();
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("count")).toBe("8");
    expect(data.get("shortAnswer")).toBe("2");
    expect(data.get("hitungan")).toBe("1");
  });

  it("starts from the isian singkat rows in the link", async () => {
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        selectedCount={4}
        selectedRows={{ shortAnswer: 1, hitungan: 2 }}
      >
        {null}
      </GenerationForm>,
    );
    expect(screen.getByText("Total 4 soal")).toBeTruthy();
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("count")).toBe("4");
    expect(data.get("shortAnswer")).toBe("1");
    expect(data.get("hitungan")).toBe("2");
  });

  it("posts the chosen quantity, difficulty and the fixed grade", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await fewer(2);
    await userEvent.click(screen.getByRole("radio", { name: "Sulit" }));
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("count")).toBe("3");
    expect(data.get("difficulty")).toBe("sulit");
    expect(data.get("grade")).toBe("8");
  });

  it("starts on the mixed levels and the contextual style, and posts both", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    const levels = screen.getByRole("group", { name: "Tingkat berpikir" });
    expect(
      within(levels).getByRole<HTMLInputElement>("radio", { name: "Campuran" }).checked,
    ).toBe(true);
    expect(screen.getByText("Opsi lain")).toBeTruthy();
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "Kontekstual", hidden: true })
        .checked,
    ).toBe(true);
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("level")).toBe("mix");
    expect(data.get("style")).toBe("kontekstual");
  });

  it("posts one level and the direct style when chosen", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await userEvent.click(screen.getByRole("radio", { name: "HOTS" }));
    await userEvent.click(screen.getByText("Opsi lain"));
    await userEvent.click(screen.getByRole("radio", { name: "Langsung" }));
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("level")).toBe("hots");
    expect(data.get("style")).toBe("langsung");
  });

  it("asks for no figures until the teacher allows them", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await userEvent.click(screen.getByText("Opsi lain"));
    const figures = screen.getByRole("group", { name: "Gambar" });
    expect(
      within(figures).getByRole<HTMLInputElement>("radio", { name: "Tanpa gambar" })
        .checked,
    ).toBe(true);
    await userEvent.click(
      within(figures).getByRole("radio", { name: "Boleh bergambar" }),
    );
    await send();
    expect(actionMock.fn.mock.calls[0][1].get("figures")).toBe("auto");
  });

  it("offers decorative pictures only when the feature is on, off by default", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await userEvent.click(screen.getByText("Opsi lain"));
    expect(screen.queryByRole("group", { name: "Gambar ilustrasi" })).toBeNull();
    cleanup();

    renderWithIntl(
      <GenerationForm selectedTopic="spldv" pictures>
        {null}
      </GenerationForm>,
    );
    await toQuestions();
    await userEvent.click(screen.getByText("Opsi lain"));
    const group = screen.getByRole("group", { name: "Gambar ilustrasi" });
    const radio = (name: string) =>
      within(group).getByRole<HTMLInputElement>("radio", { name });
    expect(radio("Tidak").checked).toBe(true);
    await userEvent.click(radio("Ya"));
    await send();
    expect(actionMock.fn.mock.calls[0][1].get("pictures")).toBe("on");
  });

  it.each([
    ["Tingkat berpikir", /^LOTS: mengingat/],
    ["Gaya soal", /^Kontekstual: soal cerita/],
    ["Gambar", /^Boleh bergambar: soal yang cocok/],
    ["Gambar ilustrasi", /^Ya: soal cerita/],
  ])("keeps the explanation of %s behind a help button", async (label, text) => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" pictures>
        {null}
      </GenerationForm>,
    );
    await toQuestions();
    await userEvent.click(screen.getByText("Opsi lain"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    await press(`Penjelasan: ${label}`);
    expect((await screen.findByRole("tooltip")).textContent).toMatch(text);
  });

  it("announces how the chosen number of questions is split over the levels", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    const plan = screen.getByText("1 LOTS, 2 MOTS, 2 HOTS", { selector: "p" });
    expect(plan.getAttribute("aria-live")).toBe("polite");
    await fewer(3);
    expect(plan.textContent).toBe("0 LOTS, 1 MOTS, 1 HOTS");
    await userEvent.click(screen.getByRole("radio", { name: "LOTS" }));
    expect(plan.textContent).toBe("2 LOTS, 0 MOTS, 0 HOTS");
  });

  it("posts the way back to an assessment only when it is given", async () => {
    const back = "/assessment-builder/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const { unmount } = renderWithIntl(
      <GenerationForm selectedTopic="spldv" returnTo={back}>
        {null}
      </GenerationForm>,
    );
    await send();
    expect(actionMock.fn.mock.calls[0][1].get("returnTo")).toBe(back);
    unmount();
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    expect(actionMock.fn.mock.calls[1][1].has("returnTo")).toBe(false);
  });

  it("shows the topic error as an alert", async () => {
    actionMock.fn.mockResolvedValueOnce({
      fieldErrors: { topic: "topik" },
    });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    const error = await screen.findByText("Pilih satu topik terlebih dahulu.");
    expect(error.getAttribute("role")).toBe("alert");
  });

  it("adds the source step when the page offers materials, and shows its error", async () => {
    actionMock.fn.mockResolvedValueOnce({
      fieldErrors: { material: "pagesUnavailable" },
    });
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        materials={[{ id: "m1", title: "Buku SPLDV", pageCount: 3, sections: [] }]}
      >
        {null}
      </GenerationForm>,
    );
    expect(screen.getByRole("heading", { name: "Sumber soal" })).toBeTruthy();
    await send();
    const error = await screen.findByText(/Ada halaman yang tidak ada/);
    expect(error.getAttribute("role")).toBe("alert");
    expect(actionMock.fn.mock.calls[0][1].get("source")).toBe("topic");
  });

  it("has no source step without materials", () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    expect(screen.queryByRole("heading", { name: "Sumber soal" })).toBeNull();
  });

  it("offers the topic error id to its children so the list can reference it", async () => {
    function Probe() {
      const id = useContext(TopicErrorContext);
      return <div data-testid="probe">{id ?? "none"}</div>;
    }
    actionMock.fn.mockResolvedValueOnce({
      fieldErrors: { topic: "topik" },
    });
    renderWithIntl(
      <GenerationForm selectedTopic="spldv">
        <Probe />
      </GenerationForm>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("none");
    await send();
    const error = await screen.findByText("Pilih satu topik terlebih dahulu.");
    expect(screen.getByTestId("probe").textContent).toBe(error.id);
  });

  it("keeps the chosen quantity and difficulty after the action returns errors", async () => {
    actionMock.fn.mockResolvedValueOnce({
      fieldErrors: { topic: "topik" },
    });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await fewer(2);
    await userEvent.click(screen.getByRole("radio", { name: "Sulit" }));
    await send();
    await screen.findByText("Pilih satu topik terlebih dahulu.");
    expect(screen.getByText("Total 3 soal")).toBeTruthy();
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "Sulit", hidden: true })
        .checked,
    ).toBe(true);
  });

  it("disables the button and shows the progress label while the action is pending", async () => {
    let resolve: (state: GenerationFormState) => void = () => undefined;
    actionMock.fn.mockImplementationOnce(
      () => new Promise<GenerationFormState>((r) => (resolve = r)),
    );
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    const pending = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Membuat…",
    });
    expect(pending.disabled).toBe(true);
    expect(pending.getAttribute("aria-busy")).toBe("true");
    expect(pending.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    await act(() => {
      resolve({});
      return Promise.resolve();
    });
    expect(
      (await screen.findByRole<HTMLButtonElement>("button", { name: "Buat soal" }))
        .disabled,
    ).toBe(false);
  });

  it("opens the questions for a server error on the count, with focus in the group", async () => {
    actionMock.fn.mockResolvedValueOnce({ fieldErrors: { count: "jumlah" } });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    const error = await screen.findByText("Pilih jumlah soal 1 sampai 20.");
    const group = await screen.findByRole("group", { name: "Jumlah soal" });
    expect(group.getAttribute("aria-describedby")).toBe(error.id);
    expect(group.getAttribute("data-invalid")).toBe("true");
    await waitFor(() => {
      expect(group.contains(document.activeElement)).toBe(true);
    });
  });

  it("shows the generic error", async () => {
    actionMock.fn.mockResolvedValueOnce({ error: "generic" });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    expect((await screen.findByRole("alert")).textContent).toContain("Terjadi kesalahan");
  });

  it("links to the active request when one exists", async () => {
    actionMock.fn.mockResolvedValueOnce({
      activeRequestId: "55555555-5555-4555-8555-555555555555",
    });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    const link = await screen.findByRole<HTMLAnchorElement>("link", {
      name: "Buka permintaan itu",
    });
    expect(link.getAttribute("href")).toBe(
      "/generate/55555555-5555-4555-8555-555555555555",
    );
  });

  it("shows the daily limit with the remaining count and the reset time in the viewer's zone", async () => {
    actionMock.fn.mockResolvedValueOnce({
      dailyLimit: {
        limit: 30,
        used: 25,
        remaining: 5,
        resetsAt: "2026-11-10T17:00:00.000Z",
      },
    });
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await send();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("25 dari 30");
    expect(alert.textContent).toContain("Sisa 5 soal");
    // 17:00 UTC is 00:00 on 11 Nov in Asia/Jakarta (the test provider's zone).
    expect(alert.textContent).toContain("11 November");
    expect(alert.textContent).toContain("00.00");
  });

  it("groups the controls of each step under its headings", () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" gradeSlot={<GradeSelector />}>
        <input type="hidden" name="topic" value="" />
      </GenerationForm>,
    );
    const titles = (level: number) =>
      screen
        .getAllByRole("heading", { level, hidden: true })
        .map((heading) => heading.textContent);
    expect(titles(2)).toEqual(["Topik", "Soal", "Ringkasan"]);
    expect(titles(3)).toEqual([
      "Pilih kelas",
      "Pilih topik",
      "Jumlah soal",
      "Tingkat kesulitan",
      "Tingkat berpikir",
      // The sections of the summary: on the last step and in the panel beside the others.
      "Topik",
      "Soal",
      "Topik",
      "Soal",
    ]);
  });

  it("marks the selected count and difficulty with a visible selected style", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    const radio = screen.getByRole<HTMLInputElement>("radio", { name: "Sedang" });
    expect(radio.checked).toBe(true);
    const label = document.querySelector(`label[for="${radio.id}"]`)!;
    expect(label.className).toContain("peer-checked:bg-primary");
    expect(label.className).toContain("min-h-13");
    expect(screen.getByText("Total 5 soal")).toBeTruthy();
  });

  it("shows what is left of today's questions beside the total", () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" quota={{ limit: 30, remaining: 12 }}>
        {null}
      </GenerationForm>,
    );
    expect(screen.getByText("Sisa hari ini: 12 dari 30 soal")).toBeTruthy();
    expect(screen.getByText("Total 5 soal")).toBeTruthy();
  });

  it("starts from the count in the link (Buat n soal lagi), still inside the remainder", () => {
    const { unmount } = renderWithIntl(
      <GenerationForm selectedTopic="spldv" selectedCount={2}>
        {null}
      </GenerationForm>,
    );
    expect(screen.getByText("Total 2 soal")).toBeTruthy();
    unmount();
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        selectedCount={8}
        quota={{ limit: 30, remaining: 4 }}
      >
        {null}
      </GenerationForm>,
    );
    expect(screen.getByText("Total 4 soal")).toBeTruthy();
  });

  it("starts inside the remainder and blocks a count above it", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" quota={{ limit: 30, remaining: 3 }}>
        {null}
      </GenerationForm>,
    );
    await toQuestions();
    // The default of 5 is cut to the 3 that are left; no more can be added.
    expect(screen.getByText("Total 3 soal")).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Tambah Pilihan ganda" })
        .disabled,
    ).toBe(true);
    await toSummary();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Buat soal" }).disabled,
    ).toBe(false);
  });

  it("goes no further and says why when nothing is left today", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" quota={{ limit: 30, remaining: 0 }}>
        {null}
      </GenerationForm>,
    );
    await toQuestions();
    expect(
      screen.getByText("Batas harian sudah terpakai. Coba lagi besok."),
    ).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Lanjut ke Ringkasan" })
        .disabled,
    ).toBe(true);
  });

  const panelText = () =>
    screen.getByRole("complementary", { name: "Ringkasan pilihan" }).textContent;

  it("says and posts the same number when fewer are left than the default", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" quota={{ limit: 30, remaining: 3 }}>
        {null}
      </GenerationForm>,
    );
    expect(panelText()).toContain("Pilihan ganda3 soal");
    expect(panelText()).toContain("Jumlah soal3 soal");
    await toQuestions();
    expect(screen.getByText("1 LOTS, 1 MOTS, 1 HOTS", { selector: "p" })).toBeTruthy();
    await send();
    expect(actionMock.fn.mock.calls[0][1].get("count")).toBe("3");
  });

  it("says and posts the same rows when a link asks for more than is left", async () => {
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        selectedCount={8}
        selectedRows={{ shortAnswer: 2, hitungan: 3 }}
        quota={{ limit: 30, remaining: 4 }}
      >
        {null}
      </GenerationForm>,
    );
    expect(panelText()).toContain("Isian singkat2 soal");
    expect(panelText()).toContain("Hitungan2 soal");
    expect(panelText()).not.toContain("Pilihan ganda");
    expect(panelText()).toContain("Jumlah soal4 soal");
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("count")).toBe("4");
    expect(data.get("shortAnswer")).toBe("2");
    expect(data.get("hitungan")).toBe("2");
  });

  it("summarises no questions when nothing is left today", () => {
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        selectedCount={4}
        selectedRows={{ shortAnswer: 2 }}
        quota={{ limit: 30, remaining: 0 }}
      >
        {null}
      </GenerationForm>,
    );
    expect(panelText()).toContain("Jumlah soal0 soal");
    expect(panelText()).not.toContain("Isian singkat");
    expect(panelText()).toContain("0 LOTS, 0 MOTS, 0 HOTS");
  });

  it("stays on the questions when no question is asked for", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    await fewer(5);
    expect(screen.getByText("Total 0 soal")).toBeTruthy();
    await toSummary();
    expect(await screen.findByText("Pilih jumlah soal 1 sampai 20.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Buat soal" })).toBeNull();
  });

  it("posts up to 20 questions and no more", async () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    await toQuestions();
    const more = screen.getByRole("button", { name: "Tambah Pilihan ganda" });
    for (let i = 0; i < 20; i += 1) await userEvent.click(more);
    expect(screen.getByText("Total 20 soal")).toBeTruthy();
    expect((more as HTMLButtonElement).disabled).toBe(true);
    await send();
    expect(actionMock.fn.mock.calls[0][1].get("count")).toBe("20");
  });

  it("has a single primary submit button", () => {
    renderWithIntl(<GenerationForm selectedTopic="spldv">{null}</GenerationForm>);
    const submits = screen
      .getAllByRole("button", { hidden: true })
      .filter((button) => button.getAttribute("type") === "submit");
    expect(submits).toHaveLength(1);
    expect(submits[0].className).toContain("bg-primary");
  });

  it("keeps the posted field names grade, topic, count and difficulty", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" gradeSlot={<GradeSelector />}>
        <input type="hidden" name="topic" value="spldv" />
      </GenerationForm>,
    );
    await send();
    const data = actionMock.fn.mock.calls[0][1];
    // The pickers' own choice radios may post too; the action reads only these four names.
    for (const name of ["grade", "topic", "count", "difficulty"]) {
      expect(data.has(name), name).toBe(true);
    }
    expect(data.getAll("grade")).toEqual(["8"]);
  });
});

describe("GenerationForm steps", () => {
  const panel = (name: string) =>
    screen
      .getByRole("heading", { level: 2, name, hidden: true })
      .closest<HTMLElement>("[data-panel]")!;
  const form = () => (
    <GenerationForm selectedTopic="spldv">
      <input type="hidden" name="topic" value="spldv" />
    </GenerationForm>
  );
  const current = () =>
    within(screen.getByRole("list", { name: "Langkah" }))
      .getAllByRole("button")
      .find((step) => step.getAttribute("aria-current") === "step")?.textContent;

  it("lists the three steps and marks the current one", async () => {
    renderWithIntl(form());
    const items = within(screen.getByRole("list", { name: "Langkah" })).getAllByRole(
      "listitem",
    );
    expect(items.map((item) => item.textContent)).toEqual([
      "1Topik",
      "2Soal",
      "3Ringkasan",
    ]);
    expect(current()).toBe("1Topik");
    await toQuestions();
    expect(current()).toBe("2Soal");
  });

  it("hides the other panels but keeps their fields in the form", async () => {
    const { container } = renderWithIntl(form());
    expect(panel("Topik").hidden).toBe(false);
    expect(panel("Soal").hidden).toBe(true);
    expect(panel("Ringkasan").hidden).toBe(true);
    const names = () => [...new FormData(container.querySelector("form")!).keys()];
    const first = names();
    expect(first).toEqual(expect.arrayContaining(["topic", "count", "difficulty"]));
    await toQuestions();
    expect(panel("Topik").hidden).toBe(true);
    expect(panel("Soal").hidden).toBe(false);
    expect(names()).toEqual(first);
  });

  it("points the step buttons backward and forward with arrows", () => {
    renderWithIntl(form());
    const button = (name: string) => screen.getByRole("button", { name, hidden: true });
    for (const name of ["Lanjut ke Soal", "Lanjut ke Ringkasan"]) {
      expect(button(name).lastElementChild?.getAttribute("class")).toContain(
        "lucide-arrow-right",
      );
    }
    for (const name of ["Kembali ke Topik", "Kembali ke Soal"]) {
      expect(button(name).firstElementChild?.getAttribute("class")).toContain(
        "lucide-arrow-left",
      );
    }
  });

  it("keeps each step's name for screen readers only", () => {
    renderWithIntl(form());
    for (const name of ["Topik", "Soal", "Ringkasan"]) {
      const heading = screen.getByRole("heading", { level: 2, name, hidden: true });
      expect(heading.className).toBe("sr-only");
    }
  });

  it("moves focus to the heading of the step it opens", async () => {
    renderWithIntl(form());
    const heading = (name: string) => screen.getByRole("heading", { level: 2, name });
    await toQuestions();
    expect(document.activeElement).toBe(heading("Soal"));
    await toSummary();
    expect(document.activeElement).toBe(heading("Ringkasan"));
    await press("Kembali ke Soal");
    expect(document.activeElement).toBe(heading("Soal"));
    await press("Kembali ke Topik");
    expect(document.activeElement).toBe(heading("Topik"));
  });

  const stepButton = (name: RegExp) =>
    within(screen.getByRole("list", { name: "Langkah" })).getByRole("button", { name });

  it("draws every step as a button, joined by a line filled up to the current one", async () => {
    renderWithIntl(form());
    const list = screen.getByRole("list", { name: "Langkah" });
    expect(within(list).getAllByRole("button")).toHaveLength(3);
    const lines = () =>
      [...list.querySelectorAll("[data-connector]")].map((line) =>
        line.getAttribute("data-connector"),
      );
    expect(lines()).toEqual(["ahead", "ahead"]);
    await toQuestions();
    expect(lines()).toEqual(["done", "ahead"]);
  });

  it("goes back to any earlier step from the step list", async () => {
    renderWithIntl(form());
    await toQuestions();
    await toSummary();
    await userEvent.click(stepButton(/Topik/));
    expect(current()).toBe("1Topik");
  });

  it("goes forward from the step list past the steps that are filled in", async () => {
    renderWithIntl(form());
    await userEvent.click(stepButton(/Ringkasan/));
    await waitFor(() => {
      expect(current()).toBe("3Ringkasan");
    });
    expect(actionMock.fn).not.toHaveBeenCalled();
  });

  it("stops at the first step that fails, with its error", async () => {
    renderWithIntl(<GenerationForm selectedTopic={null}>{null}</GenerationForm>);
    await userEvent.click(stepButton(/Ringkasan/));
    expect(await screen.findByText("Pilih satu topik terlebih dahulu.")).toBeTruthy();
    expect(current()).toBe("1Topik");
  });

  it("puts the topic error above the topics and brings it into view", async () => {
    const scrolled: Element[] = [];
    // jsdom has no scrollIntoView.
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value(this: Element) {
        scrolled.push(this);
      },
    });
    try {
      renderWithIntl(
        <GenerationForm selectedTopic={null}>
          <p>Daftar topik</p>
        </GenerationForm>,
      );
      await userEvent.click(stepButton(/Ringkasan/));
      const error = await screen.findByText("Pilih satu topik terlebih dahulu.");
      expect(
        error.compareDocumentPosition(screen.getByText("Daftar topik")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await waitFor(() => {
        expect(scrolled).toContain(error);
      });
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("stops at the questions when they fail on the way to the summary", async () => {
    renderWithIntl(form());
    await toQuestions();
    await fewer(5);
    await userEvent.click(stepButton(/Topik/));
    await userEvent.click(stepButton(/Ringkasan/));
    expect(await screen.findByText("Pilih jumlah soal 1 sampai 20.")).toBeTruthy();
    expect(current()).toBe("2Soal");
  });

  it("goes no further than the questions from the step list when nothing is left today", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" quota={{ limit: 30, remaining: 0 }}>
        <input type="hidden" name="topic" value="spldv" />
      </GenerationForm>,
    );
    await userEvent.click(stepButton(/Ringkasan/));
    await waitFor(() => {
      expect(current()).toBe("2Soal");
    });
  });

  it("summarises the choices, and Ubah opens a step on its first field", async () => {
    renderWithIntl(
      <GenerationForm
        selectedTopic="spldv"
        gradeSlot={<GradeSelector />}
        topics={[{ stableKey: "spldv", title: "SPLDV", element: { name: "Aljabar" } }]}
      >
        <input type="hidden" name="topic" value="spldv" />
      </GenerationForm>,
    );
    await toQuestions();
    await toSummary();
    expect(screen.getByRole("region", { name: "Ringkasan" }).textContent).toContain(
      "SPLDV",
    );
    await press("Ubah bagian Topik");
    expect(current()).toBe("1Topik");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Kelas 8/ }));
    await toQuestions();
    await toSummary();
    await press("Ubah bagian Soal");
    expect(current()).toBe("2Soal");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Tambah jenis soal" }),
    );
  });

  it("keeps a live summary beside the steps, but not beside the summary step", async () => {
    renderWithIntl(form());
    const aside = () =>
      screen.queryByRole("complementary", { name: "Ringkasan pilihan" });
    expect(aside()?.className).toContain("hidden");
    expect(aside()?.className).toContain("xl:block");
    // Below 1280 px, beside the full sidebar, a panel would leave the steps too narrow.
    expect(aside()?.className).not.toContain("lg:");
    expect(within(aside()!).queryByRole("button")).toBeNull();
    await toQuestions();
    expect(aside()!.textContent).toContain("Jumlah soal5 soal");
    await press("Tambah Pilihan ganda");
    expect(aside()!.textContent).toContain("Jumlah soal6 soal");
    await toSummary();
    expect(aside()).toBeNull();
  });

  it("takes Enter on an earlier step as that step's Lanjut, not as the request", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv" materials={[]}>
        <input type="hidden" name="topic" value="spldv" />
      </GenerationForm>,
    );
    screen.getByRole("radio", { name: "Topik kurikulum" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => {
      expect(current()).toBe("2Soal");
    });
    screen.getByRole("radio", { name: "Sedang" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => {
      expect(current()).toBe("3Ringkasan");
    });
    expect(actionMock.fn).not.toHaveBeenCalled();
  });
});

describe("GenerationForm with the real topic picker", () => {
  const BACK =
    "/assessment-builder/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?since=2026-11-19T10%3A00%3A00.000Z";
  const MATERIAL = "55555555-5555-4555-8555-555555555555";
  const SECTION = "66666666-6666-4666-8666-666666666666";
  const MATERIALS: GenerationMaterial[] = [
    {
      id: MATERIAL,
      title: "Buku SPLDV",
      pageCount: 12,
      sections: [{ id: SECTION, title: "Bab 1 Persamaan", pageStart: 1, pageEnd: 5 }],
    },
  ];
  const version = {
    id: "v",
    code: "c",
    title: "Kurikulum Merdeka",
    sourceTitle: "S",
    sourceUrl: "https://example.test",
    decreeRef: null,
    publishedOn: "2025-07-16",
    retrievedOn: "2026-09-23",
  };
  const topics = [
    {
      id: "spldv",
      stableKey: "spldv",
      grade: 8 as const,
      title: "SPLDV",
      scopeNotes: "Catatan",
      sortOrder: 1,
      sourceRef: "ref",
      element: { code: "aljabar", name: "Aljabar" },
      objectives: [],
    },
    {
      id: "pythagoras",
      stableKey: "pythagoras",
      grade: 8 as const,
      title: "Teorema Pythagoras",
      scopeNotes: "Segitiga",
      sortOrder: 2,
      sourceRef: "ref",
      element: { code: "geometri", name: "Geometri" },
      objectives: [],
    },
  ];

  // The page re-renders from the URL after the picker's router.replace: the new URL has no returnTo.
  function Page({
    returnTo = BACK,
    materials,
  }: {
    returnTo?: string;
    materials?: GenerationMaterial[];
  }) {
    const [params, setParams] = useState<{ returnTo?: string; topic: string | null }>({
      returnTo,
      topic: null,
    });
    routerMock.replace.mockImplementation((href: string) => {
      const url = new URL(href, "http://x");
      setParams({
        returnTo: url.searchParams.get("returnTo") ?? undefined,
        topic: url.searchParams.get("topic"),
      });
    });
    return (
      <GenerationForm
        selectedTopic={params.topic}
        returnTo={params.returnTo}
        materials={materials}
        topics={topics}
      >
        <TopicPicker topics={topics} version={version} selectedKey={params.topic} />
      </GenerationForm>
    );
  }

  const submit = send;
  const chooseTopic = async () => {
    await userEvent.click(screen.getByRole("button", { name: /^Aljabar/ }));
    await userEvent.click(screen.getByRole("radio", { name: /SPLDV/ }));
  };
  const pickMaterial = async () => {
    await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
    await chooseOption(screen.getByRole("combobox", { name: "Materi" }), "Buku SPLDV");
  };

  describe("choosing another grade", () => {
    const bilangan = {
      ...topics[0],
      id: "bilangan",
      stableKey: "bilangan",
      grade: 7 as const,
      title: "Bilangan Bulat",
      element: { code: "bilangan", name: "Bilangan" },
    };
    const catalogue = [bilangan, ...topics];

    // Stands for the server page: the URL names the grade and the topic it renders.
    function GradePage({ materials }: { materials?: GenerationMaterial[] }) {
      const [url, setUrl] = useState<{ grade: 7 | 8; topic: string | null }>({
        grade: 8,
        topic: null,
      });
      routerMock.replace.mockImplementation((href: string) => {
        const params = new URL(href, "http://x").searchParams;
        setUrl({
          grade: params.get("grade") === "7" ? 7 : 8,
          topic: params.get("topic"),
        });
      });
      const shown = catalogue.filter((topic) => topic.grade === url.grade);
      return (
        <GenerationForm
          grade={url.grade}
          gradeSlot={<GradeSelector selected={url.grade} available={[7, 8]} />}
          selectedTopic={url.topic}
          materials={materials}
          topics={shown}
        >
          <TopicPicker
            key={url.grade}
            topics={shown}
            version={version}
            selectedKey={url.topic}
          />
        </GenerationForm>
      );
    }
    const gradeRadio = (grade: number) =>
      screen.getByRole<HTMLInputElement>("radio", {
        name: `Kelas ${String(grade)}`,
      });

    it("clears the topic and element, and keeps the other steps' choices", async () => {
      renderWithIntl(<GradePage />);
      await chooseTopic();
      await toQuestions();
      await fewer(2);
      await userEvent.click(screen.getByRole("radio", { name: "Sulit" }));
      await press("Kembali ke Topik");

      gradeRadio(8).focus();
      await userEvent.keyboard("{ArrowLeft}");
      expect(gradeRadio(7).checked).toBe(true);
      expect(document.activeElement).toBe(gradeRadio(7));
      expect(screen.queryByRole("radio", { name: /SPLDV/ })).toBeNull();
      expect(
        screen.getByRole("button", { name: /^Bilangan/ }).getAttribute("aria-pressed"),
      ).toBe("false");
      await press("Lanjut ke Soal");
      expect(await screen.findByRole("alert")).toBeTruthy();

      await userEvent.click(screen.getByRole("button", { name: /^Bilangan/ }));
      await userEvent.click(screen.getByRole("radio", { name: /Bilangan Bulat/ }));
      await toQuestions();
      await toSummary();
      expect(screen.getByText("Kelas 7", { selector: "dd" })).toBeTruthy();
      await press("Buat soal");
      const data = actionMock.fn.mock.calls[0][1];
      expect(data.get("grade")).toBe("7");
      expect(data.get("topic")).toBe("bilangan");
      expect(data.get("count")).toBe("3");
      expect(data.get("difficulty")).toBe("sulit");
    });

    it("looks for the material's topic again in the new grade", async () => {
      renderWithIntl(<GradePage materials={MATERIALS} />);
      await pickMaterial();
      await waitFor(() => {
        expect(lookupMock.fn).toHaveBeenLastCalledWith(
          { materialId: MATERIAL, scope: "all" },
          8,
        );
      });
      lookupMock.fn.mockResolvedValue({ ok: false, reason: "none" });
      await userEvent.click(screen.getByText("Kelas 7"));
      await waitFor(() => {
        expect(lookupMock.fn).toHaveBeenLastCalledWith(
          { materialId: MATERIAL, scope: "all" },
          7,
        );
      });
      expect(await screen.findByRole("button", { name: /^Bilangan/ })).toBeTruthy();
    });
  });

  describe("what one submit posts", () => {
    const click = (name: string | RegExp) =>
      userEvent.click(screen.getByRole("button", { name }));
    const radio = (name: string) => userEvent.click(screen.getByRole("radio", { name }));
    const posted = () => [...actionMock.fn.mock.calls[0][1].entries()];

    function renderForm(materials?: GenerationMaterial[]) {
      renderWithIntl(
        <GenerationForm
          selectedTopic="spldv"
          returnTo={BACK}
          materials={materials}
          quota={{ limit: 30, remaining: 30 }}
          pictures
        >
          <TopicPicker topics={topics} version={version} selectedKey="spldv" />
        </GenerationForm>,
      );
    }

    async function chooseQuestions() {
      await toQuestions();
      await click("Tambah Isian singkat");
      await click("Tambah Uraian");
      for (const type of [
        "Hitungan",
        "PG kompleks: pilih semua",
        "PG kompleks: Benar/Salah",
        "PG kompleks: Sesuai/Tidak sesuai",
        "Menjodohkan",
        "Pilihan ganda beralasan",
        "Soal berstimulus",
      ]) {
        await addKind(type);
      }
      await radio("Sulit");
      await radio("HOTS");
      await userEvent.click(screen.getByText("Opsi lain"));
      await radio("Langsung");
    }

    const questionEntries = [
      ["count", "16"],
      ["shortAnswer", "1"],
      ["hitungan", "1"],
      ["multiSelect", "1"],
      ["trueFalse", "1"],
      ["agree", "1"],
      ["essay", "1"],
      ["matching", "1"],
      ["twoTier", "1"],
      ["sets", "multiple_choice:3"],
      ["difficulty", "sulit"],
      ["level", "hots"],
      ["style", "langsung"],
    ];

    it("posts every choice of a topic request", async () => {
      renderForm();
      await chooseQuestions();
      await userEvent.click(
        within(screen.getByRole("group", { name: "Gambar" })).getByRole("radio", {
          name: "Tanpa gambar",
        }),
      );
      await userEvent.click(
        within(screen.getByRole("group", { name: "Gambar ilustrasi" })).getByRole(
          "radio",
          { name: "Ya" },
        ),
      );
      await toSummary();
      await click("Buat soal");
      expect(posted()).toEqual([
        ["grade", "8"],
        ["returnTo", BACK],
        ["topic", "spldv"],
        ["topic-choice", "spldv"],
        ...questionEntries,
        ["figures", "off"],
        ["pictures", "on"],
      ]);
    });

    it("posts every choice of a material request", async () => {
      renderForm(MATERIALS);
      await pickMaterial();
      await radio("Halaman");
      await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "2-3");
      await chooseQuestions();
      await toSummary();
      await click("Buat soal");
      expect(posted()).toEqual([
        ["grade", "8"],
        ["returnTo", BACK],
        ["source", "material"],
        ["materialId", MATERIAL],
        ["materialScope", "pages"],
        ["pages", "2-3"],
        ["topic", "spldv"],
        ["topic-choice", "spldv"],
        ...questionEntries,
        ["figures", "off"],
      ]);
    });
  });

  it("shows figures as off and locked while the source is a material", async () => {
    renderWithIntl(<Page materials={MATERIALS} />);
    const radio = (name: string) =>
      within(screen.getByRole("group", { name: "Gambar" })).getByRole<HTMLInputElement>(
        "radio",
        { name },
      );
    await chooseTopic();
    await pickMaterial();
    await toQuestions();
    await userEvent.click(screen.getByText("Opsi lain"));
    expect(radio("Tanpa gambar").checked).toBe(true);
    expect(radio("Tanpa gambar").disabled).toBe(true);
    expect(radio("Boleh bergambar").disabled).toBe(true);
    expect(
      screen.getByText("Gambar tidak dipakai bila soal dibuat dari materi."),
    ).toBeTruthy();

    await press("Kembali ke Topik");
    await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
    await toQuestions();
    expect(radio("Tanpa gambar").checked).toBe(true);
    expect(radio("Boleh bergambar").disabled).toBe(false);
  });

  it("still posts returnTo after choosing a topic rewrote the URL", async () => {
    renderWithIntl(<Page />);
    await chooseTopic();
    expect(routerMock.replaced).toBe(true);
    await submit();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("topic")).toBe("spldv");
    expect(data.get("returnTo")).toBe(BACK);
  });

  it("keeps returnTo and the material choice when the topic URL changes after them", async () => {
    renderWithIntl(<Page materials={MATERIALS} />);
    await pickMaterial();
    await userEvent.click(screen.getByRole("radio", { name: "Halaman" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "2-3");
    await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
    await chooseTopic();
    expect(routerMock.replaced).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
    await submit();
    expect(actionMock.fn).toHaveBeenCalledTimes(1);
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("returnTo")).toBe(BACK);
    expect(data.get("source")).toBe("material");
    expect(data.get("materialId")).toBe(MATERIAL);
    expect(data.get("materialScope")).toBe("pages");
    expect(data.get("pages")).toBe("2-3");
  });

  it("returns to the topic step for a server topic error, with focus there", async () => {
    actionMock.fn.mockResolvedValueOnce({ fieldErrors: { topic: "topicUnknown" } });
    renderWithIntl(<Page />);
    await chooseTopic();
    await send();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("radio", { name: /SPLDV/ }));
    });
    expect(screen.queryByRole("button", { name: "Buat soal" })).toBeNull();
  });

  it("checks the topic in the browser: the error shows, the action is not called, focus moves to the list", async () => {
    renderWithIntl(<Page />);
    await submit();
    const error = await screen.findByText("Pilih satu topik terlebih dahulu.");
    expect(error.getAttribute("role")).toBe("alert");
    expect(actionMock.fn).not.toHaveBeenCalled();
    const list = screen.getByRole("group", { name: "Pilih topik" });
    expect(list.getAttribute("aria-describedby")).toBe(error.id);
    expect(list.getAttribute("data-invalid")).toBe("true");
    // No Elemen is chosen yet: its card is the first thing to do.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Aljabar/ }));
  });

  it("choosing a topic in the picker clears the topic error after a failed submit", async () => {
    renderWithIntl(<Page />);
    await submit();
    await screen.findByText("Pilih satu topik terlebih dahulu.");
    await chooseTopic();
    await waitFor(() => {
      expect(screen.queryByText("Pilih satu topik terlebih dahulu.")).toBeNull();
    });
    expect(
      screen.getByRole("group", { name: "Pilih topik" }).hasAttribute("aria-describedby"),
    ).toBe(false);
    await submit();
    expect(actionMock.fn).toHaveBeenCalledTimes(1);
  });

  it("starts from the topic in the URL", async () => {
    renderWithIntl(
      <GenerationForm selectedTopic="spldv">
        <TopicPicker topics={topics} version={version} selectedKey="spldv" />
      </GenerationForm>,
    );
    await submit();
    expect(actionMock.fn).toHaveBeenCalledTimes(1);
    expect(actionMock.fn.mock.calls[0][1].get("topic")).toBe("spldv");
  });

  it("count and difficulty default to 5 and sedang and are posted", async () => {
    renderWithIntl(<Page />);
    await chooseTopic();
    await submit();
    const data = actionMock.fn.mock.calls[0][1];
    expect(data.get("count")).toBe("5");
    expect(data.get("difficulty")).toBe("sedang");
    expect(data.get("source")).toBeNull();
  });

  it("checks the material fields only when the source is a material", async () => {
    renderWithIntl(<Page materials={MATERIALS} />);
    await chooseTopic();
    await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
    await submit();
    const error = await screen.findByText("Pilih materi terlebih dahulu.");
    expect(error.id).toBe("error-material");
    expect(actionMock.fn).not.toHaveBeenCalled();
    const select = screen.getByRole("combobox", { name: "Materi" });
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(select);

    // Back to the topic: the hidden branch's error goes and no longer blocks the submit.
    await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
    await waitFor(() => {
      expect(screen.queryByText("Pilih materi terlebih dahulu.")).toBeNull();
    });
    await submit();
    expect(actionMock.fn).toHaveBeenCalledTimes(1);
    expect(actionMock.fn.mock.calls[0][1].get("source")).toBe("topic");
  });

  it("re-checks the chosen chapters and the page list as the teacher fixes them", async () => {
    renderWithIntl(<Page materials={MATERIALS} />);
    await chooseTopic();
    await pickMaterial();
    await userEvent.click(screen.getByRole("radio", { name: "Bab" }));
    await submit();
    await screen.findByText("Pilih minimal satu bab.");
    // A single chapter is still a list of chapters.
    await userEvent.click(screen.getByRole("checkbox", { name: /Bab 1 Persamaan/ }));
    await waitFor(() => {
      expect(screen.queryByText("Pilih minimal satu bab.")).toBeNull();
    });

    await userEvent.click(screen.getByRole("radio", { name: "Halaman" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "3-1");
    await submit();
    await screen.findByText(/Tulis halaman seperti 1-3, 5/);
    await userEvent.clear(screen.getByRole("textbox", { name: "Halaman" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "1-3");
    await waitFor(() => {
      expect(screen.queryByText(/Tulis halaman seperti 1-3, 5/)).toBeNull();
    });
    await submit();
    expect(actionMock.fn).toHaveBeenCalledTimes(1);
    expect(actionMock.fn.mock.calls[0][1].get("pages")).toBe("1-3");
  });

  it("drops the chapters of another material when the material changes", async () => {
    const OTHER = "77777777-7777-4777-8777-777777777777";
    renderWithIntl(
      <Page
        materials={[
          ...MATERIALS,
          {
            id: OTHER,
            title: "Lembar kerja",
            pageCount: 3,
            sections: [
              {
                id: "88888888-8888-4888-8888-888888888888",
                title: "Bab A",
                pageStart: 1,
                pageEnd: 3,
              },
            ],
          },
        ]}
      />,
    );
    await chooseTopic();
    await pickMaterial();
    await userEvent.click(screen.getByRole("radio", { name: "Bab" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Bab 1 Persamaan/ }));
    await chooseOption(screen.getByRole("combobox", { name: "Materi" }), "Lembar kerja");
    await submit();
    expect(await screen.findByText("Pilih minimal satu bab.")).toBeTruthy();
    expect(actionMock.fn).not.toHaveBeenCalled();
  });

  it("shows the server's material refusal, focuses the material and clears it on a fix", async () => {
    actionMock.fn.mockResolvedValueOnce({
      fieldErrors: { material: "pagesUnavailable" },
    });
    renderWithIntl(<Page materials={MATERIALS} />);
    await chooseTopic();
    await pickMaterial();
    await userEvent.click(screen.getByRole("radio", { name: "Halaman" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "11-12");
    await submit();
    await screen.findByText(/Ada halaman yang tidak ada/);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("combobox", { name: "Materi" }),
      );
    });
    // Every typed value stays.
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Halaman" }).value).toBe(
      "11-12",
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Halaman" }), "{Backspace}");
    await waitFor(() => {
      expect(screen.queryByText(/Ada halaman yang tidak ada/)).toBeNull();
    });
  });

  describe("the topic of a material", () => {
    const foundLine = () => screen.findByText("Topik: SPLDV");
    const searchBox = () => screen.queryByRole("searchbox", { name: "Cari topik" });
    const change = () => screen.getByRole("button", { name: "Ubah topik" });
    const pagesBox = () => screen.getByRole("textbox", { name: "Halaman" });
    const choosePythagoras = async () => {
      await userEvent.click(screen.getByRole("button", { name: /^Geometri/ }));
      await userEvent.click(screen.getByRole("radio", { name: /Pythagoras/ }));
    };
    const posted = () => actionMock.fn.mock.calls[0][1];
    const next = () =>
      userEvent.click(screen.getByRole("button", { name: "Lanjut ke Soal" }));
    const heading = () => screen.queryByRole("heading", { level: 2, name: "Soal" });
    const type = async (pages: string) => {
      await userEvent.click(screen.getByRole("radio", { name: "Halaman" }));
      await userEvent.type(pagesBox(), pages);
    };

    // The lookup waits for `answer`: on a busy computer it could finish before the next click.
    const holdLookup = () => {
      let resolve: (result: MaterialTopicResult) => void = () => undefined;
      lookupMock.fn.mockImplementationOnce(
        () => new Promise((settle) => (resolve = settle)),
      );
      return {
        asked: () =>
          waitFor(() => {
            expect(lookupMock.fn).toHaveBeenCalledTimes(1);
          }),
        answer: () =>
          act(async () => {
            resolve({
              ok: true,
              topic: { stableKey: "spldv", title: "SPLDV", element: "Aljabar" },
            });
            await Promise.resolve();
          }),
      };
    };

    it("finds the topic instead of showing the cascade, and posts it", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
      expect(searchBox()).toBeNull();
      expect(
        screen.getByText("Topik dicari otomatis setelah materi dipilih."),
      ).toBeTruthy();
      await chooseOption(screen.getByRole("combobox", { name: "Materi" }), "Buku SPLDV");
      expect(
        screen.getByText("Mencari topik…").querySelector("svg")?.getAttribute("class"),
      ).toContain("motion-safe:animate-spin");
      await foundLine();
      expect(searchBox()).toBeNull();
      expect(lookupMock.fn).toHaveBeenCalledWith(
        { materialId: MATERIAL, scope: "all" },
        8,
      );
      await send();
      expect(posted().get("topic")).toBe("spldv");
      expect(routerMock.replaced).toBe(false);
    });

    it("titles the card Topik while the topic is found for the teacher", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      const cardTitle = (name: string) =>
        screen.queryAllByRole("heading", { level: 3, name });
      expect(cardTitle("Pilih topik")).toHaveLength(1);
      await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
      expect(cardTitle("Pilih topik")).toHaveLength(0);
      await chooseOption(screen.getByRole("combobox", { name: "Materi" }), "Buku SPLDV");
      await foundLine();
      expect(cardTitle("Pilih topik")).toHaveLength(0);
      expect(cardTitle("Topik")[0].className).toContain("sr-only");
      await userEvent.click(change());
      expect(cardTitle("Pilih topik")).toHaveLength(1);
    });

    it("lets the teacher change it, keeps that choice until the material selection changes", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await foundLine();
      await userEvent.click(change());
      expect(document.activeElement).toBe(searchBox());
      await choosePythagoras();
      expect(screen.getByText("Topik: Teorema Pythagoras")).toBeTruthy();
      expect(routerMock.replaced).toBe(false);

      await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
      await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
      expect(screen.getByText("Topik: Teorema Pythagoras")).toBeTruthy();

      await type("2-3");
      await foundLine();
      expect(searchBox()).toBeNull();
      await send();
      expect(posted().get("topic")).toBe("spldv");
    });

    it("posts the topic the teacher chose instead", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await foundLine();
      await userEvent.click(change());
      await choosePythagoras();
      await send();
      expect(posted().get("topic")).toBe("pythagoras");
    });

    it("restores the curriculum topic when the teacher goes back to it", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await choosePythagoras();
      await pickMaterial();
      await foundLine();
      await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
      await send();
      expect(posted().get("topic")).toBe("pythagoras");
    });

    it("shows the cascade when it finds none", async () => {
      lookupMock.fn.mockResolvedValue({ ok: false, reason: "none" });
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      expect(
        await screen.findByText(
          "Tidak ada topik Kelas 8 yang cocok dengan materi ini. Pilih topiknya di bawah, atau ganti kelas.",
        ),
      ).toBeTruthy();
      expect(searchBox()).not.toBeNull();
      expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
      await choosePythagoras();
      await send();
      expect(posted().get("topic")).toBe("pythagoras");
    });

    it("names the grade that has the material's topic", async () => {
      lookupMock.fn.mockResolvedValue({
        ok: false,
        reason: "none",
        elsewhere: { grade: 9, title: "Lingkaran" },
      });
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      expect(
        await screen.findByText(
          "Topik materi ini ada di Kelas 9: Lingkaran. Ganti kelas, atau pilih topik di bawah.",
        ),
      ).toBeTruthy();
      expect(searchBox()).not.toBeNull();
    });

    const FAILED = "Topik belum bisa dicari. Coba lagi, atau pilih topiknya di bawah.";

    it.each([
      ["the network is down", () => Promise.reject(new Error("offline"))],
      [
        "the server fails",
        () => Promise.resolve({ ok: false, reason: "generic" } as const),
      ],
      [
        "the session ended",
        () => Promise.resolve({ ok: false, reason: "signed_out" } as const),
      ],
    ])("says the lookup failed, and tries again, when %s", async (_case, answer) => {
      lookupMock.fn.mockImplementationOnce(answer);
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      expect(await screen.findByText(FAILED)).toBeTruthy();
      expect(searchBox()).not.toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
      expect(document.activeElement?.textContent).toBe("Mencari topik…");
      await foundLine();
      expect(screen.queryByText(FAILED)).toBeNull();
      expect(searchBox()).toBeNull();
      await send();
      expect(posted().get("topic")).toBe("spldv");
    });

    it("lets the teacher choose a topic after a failed lookup", async () => {
      lookupMock.fn.mockRejectedValue(new Error("offline"));
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await screen.findByText(FAILED);
      await choosePythagoras();
      expect(screen.getByText("Topik: Teorema Pythagoras")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
      await send();
      expect(posted().get("topic")).toBe("pythagoras");
    });

    it("asks again for a selection whose lookup failed", async () => {
      lookupMock.fn.mockImplementationOnce(() => Promise.reject(new Error("offline")));
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await screen.findByText(FAILED);
      await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
      await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
      await foundLine();
      expect(lookupMock.fn).toHaveBeenCalledTimes(2);
    });

    it("asks once after the typing stops", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await foundLine();
      lookupMock.fn.mockClear();
      await type("1-3");
      await foundLine();
      expect(lookupMock.fn.mock.calls).toEqual([
        [{ materialId: MATERIAL, scope: "pages", pages: [1, 2, 3] }, 8],
      ]);
    });

    it("ignores an answer for a selection that has changed", async () => {
      let answerFirst: (result: MaterialTopicResult) => void = () => undefined;
      lookupMock.fn.mockImplementationOnce(
        () => new Promise((resolve) => (answerFirst = resolve)),
      );
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await waitFor(() => {
        expect(lookupMock.fn).toHaveBeenCalledTimes(1);
      });
      await type("2");
      await foundLine();
      await act(async () => {
        answerFirst({
          ok: true,
          topic: { stableKey: "pythagoras", title: "Teorema Pythagoras", element: "G" },
        });
        await Promise.resolve();
      });
      expect(screen.getByText("Topik: SPLDV")).toBeTruthy();
    });

    it("waits for the topic when Lanjut is pressed early, then continues", async () => {
      const lookup = holdLookup();
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await next();
      await lookup.asked();
      expect(heading()).toBeNull();
      await lookup.answer();
      await waitFor(() => {
        expect(heading()).not.toBeNull();
      });
      expect(screen.queryByText("Pilih satu topik terlebih dahulu.")).toBeNull();
    });

    it("does not move on by itself once the teacher changed what was waited for", async () => {
      const lookup = holdLookup();
      renderWithIntl(<Page materials={MATERIALS} />);
      await choosePythagoras();
      await pickMaterial();
      await next();
      await lookup.asked();
      await userEvent.click(screen.getByRole("radio", { name: "Topik kurikulum" }));
      await lookup.answer();
      expect(heading()).toBeNull();
    });

    it("shows the topic error when the awaited lookup finds none", async () => {
      lookupMock.fn.mockResolvedValue({ ok: false, reason: "none" });
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await next();
      expect(await screen.findByText("Pilih satu topik terlebih dahulu.")).toBeTruthy();
      expect(heading()).toBeNull();
    });

    it("waits for the topic when the summary step is pressed early, then continues", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await pickMaterial();
      await userEvent.click(
        within(screen.getByRole("list", { name: "Langkah" })).getByRole("button", {
          name: /Ringkasan/,
        }),
      );
      expect(await screen.findByRole("button", { name: "Buat soal" })).toBeTruthy();
    });

    it("asks only for the material while the selection is incomplete", async () => {
      renderWithIntl(<Page materials={MATERIALS} />);
      await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
      await next();
      expect(await screen.findByText("Pilih materi terlebih dahulu.")).toBeTruthy();
      expect(screen.queryByText("Pilih satu topik terlebih dahulu.")).toBeNull();
      expect(lookupMock.fn).not.toHaveBeenCalled();
    });
  });

  it("has no axe violations after a failed submit (colour contrast excluded)", async () => {
    const { container } = renderWithIntl(<Page materials={MATERIALS} />);
    await userEvent.click(screen.getByRole("radio", { name: "Dari materi" }));
    await submit();
    await screen.findByText("Pilih materi terlebih dahulu.");
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
