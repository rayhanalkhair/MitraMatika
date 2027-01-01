// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { AnswerRules } from "@/lib/answer-rules";
import { renderWithIntl } from "@/test/intl";
import type { SaveAnswerDefaultsResult } from "../actions/save-answer-defaults";

const save = vi.hoisted(() =>
  vi.fn<(input: unknown) => Promise<SaveAnswerDefaultsResult>>(),
);
vi.mock("../actions/save-answer-defaults", () => ({ saveAnswerDefaultsAction: save }));

import { AnswerDefaultsCard, AnswerDefaultsCardUnavailable } from "./AnswerDefaultsCard";

const EXACT: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

const show = (rules: AnswerRules = EXACT) =>
  renderWithIntl(<AnswerDefaultsCard rules={rules} />);
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const button = () => screen.getByRole<HTMLButtonElement>("button");
const submit = () =>
  userEvent.click(screen.getByRole("button", { name: "Simpan aturan" }));
const amount = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "Selisih paling besar" });
const status = () => screen.getByRole("status").textContent;
const saved = () =>
  waitFor(() => {
    expect(status()).toBe("Aturan jawaban sudah disimpan.");
  });

describe("AnswerDefaultsCard", () => {
  it("shows the saved rule under its heading, with what it is for", () => {
    show({ exactness: { kind: "tolerance", amount: "0.5" }, unit: "optional" });
    const card = within(screen.getByRole("region", { name: "Aturan jawaban" }));
    expect(card.getByRole("heading", { level: 2, name: "Aturan jawaban" })).toBeTruthy();
    expect(
      card.getByText(
        "Aturan awal untuk soal isian singkat dan uraian yang baru. Soal yang sudah ada tidak berubah.",
      ),
    ).toBeTruthy();
    expect(
      card.getByText(
        "Aturan ini disesuaikan dengan tiap soal. Jawaban yang pas, pecahan, akar, atau π tetap harus tepat, dan soal yang menyebut pembulatannya sendiri memakai pembulatan itu.",
      ),
    ).toBeTruthy();
    expect(radio("Boleh selisih").checked).toBe(true);
    expect(amount().value).toBe("0,5");
    expect(radio("Boleh tidak ditulis").checked).toBe(true);
    expect(screen.queryByRole("radio", { name: "Tanpa aturan" })).toBeNull();
    expect(status()).toBe("");
  });

  it("sends the chosen rule and nothing else, then says it is saved", async () => {
    show();
    await userEvent.click(radio("Dibulatkan"));
    await userEvent.click(radio("1 desimal"));
    await submit();
    await saved();
    expect(save.mock.calls).toStrictEqual([
      [{ exactness: { kind: "round", places: 1 }, unit: "required" }],
    ]);
  });

  it("sends a typed amount as it is stored", async () => {
    show();
    await userEvent.click(radio("Boleh selisih"));
    await userEvent.type(amount(), " 1.000 {Enter}");
    await saved();
    expect(save.mock.calls).toStrictEqual([
      [{ exactness: { kind: "tolerance", amount: "1000" }, unit: "required" }],
    ]);
  });

  it("is busy while saving and does not send twice", async () => {
    let answer: (result: SaveAnswerDefaultsResult) => void = () => undefined;
    save.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    await submit();
    await waitFor(() => {
      expect(button().getAttribute("aria-busy")).toBe("true");
    });
    expect(button().disabled).toBe(true);
    await userEvent.click(button());
    expect(save).toHaveBeenCalledTimes(1);
    answer({ ok: true });
    await saved();
    expect(button().disabled).toBe(false);
  });

  it("drops the confirmation as soon as something is changed", async () => {
    show();
    await submit();
    await saved();
    await userEvent.click(radio("Boleh tidak ditulis"));
    expect(status()).toBe("");
    await submit();
    await saved();
  });

  it("does not call a change made during the save saved", async () => {
    let answer: (result: SaveAnswerDefaultsResult) => void = () => undefined;
    save.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    show();
    await submit();
    await userEvent.click(radio("Dibulatkan"));
    answer({ ok: true });
    await waitFor(() => {
      expect(button().disabled).toBe(false);
    });
    expect(status()).toBe("");
  });

  it("refuses an amount that is not valid, on the field, which takes focus", async () => {
    show();
    await userEvent.click(radio("Boleh selisih"));
    await userEvent.type(amount(), "0");
    await submit();
    await screen.findByText("Tulis angka lebih dari 0, misalnya 0,5.");
    expect(amount().getAttribute("aria-invalid")).toBe("true");
    expect(amount().getAttribute("aria-describedby")).toContain("error");
    await waitFor(() => {
      expect(document.activeElement).toBe(amount());
    });
    expect(save).not.toHaveBeenCalled();

    await userEvent.type(amount(), ",5");
    await waitFor(() => {
      expect(screen.queryByText("Tulis angka lebih dari 0, misalnya 0,5.")).toBeNull();
    });
    await submit();
    await saved();
  });

  it.each([
    ["generic", "Aturan jawaban belum tersimpan. Coba lagi."],
    ["invalid", "Aturan jawaban belum tersimpan. Coba lagi."],
    ["unauthenticated", "Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan."],
  ] as const)("keeps what was typed when the answer is %s", async (error, message) => {
    save.mockResolvedValue({ ok: false, error });
    show();
    await userEvent.click(radio("Boleh selisih"));
    await userEvent.type(amount(), "0,25");
    await submit();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(amount().value).toBe("0,25");
    expect(status()).toBe("");
  });

  it("says it was not saved when the request itself fails", async () => {
    save.mockRejectedValue(new Error("offline"));
    show();
    await userEvent.click(radio("Dibulatkan"));
    await submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Aturan jawaban belum tersimpan. Coba lagi.",
    );
    expect(radio("Dibulatkan").checked).toBe(true);
  });

  it("has no axe violations after a refused amount (colour contrast excluded)", async () => {
    const { container } = show();
    await userEvent.click(radio("Boleh selisih"));
    await submit();
    await screen.findByText("Tulis angka lebih dari 0, misalnya 0,5.");
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});

describe("AnswerDefaultsCardUnavailable", () => {
  it("says the rules could not be loaded, without a form", () => {
    renderWithIntl(<AnswerDefaultsCardUnavailable />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Aturan jawaban" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      "Aturan jawaban tidak bisa dimuat. Muat ulang halaman ini untuk mencoba lagi.",
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
