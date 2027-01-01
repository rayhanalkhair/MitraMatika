// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  requireAllowedUser: vi.fn(),
  loadAccountSettings: vi.fn(),
  runAsUser: vi.fn(),
  listTemplates: vi.fn(),
  loadAnswerDefaults: vi.fn(),
}));

vi.mock("@/features/auth", () => ({
  requireAllowedUser: mocks.requireAllowedUser,
  loadAccountSettings: mocks.loadAccountSettings,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({ db: true }) }));
vi.mock("@/lib/db/client", () => ({ runAsUser: mocks.runAsUser }));
vi.mock("@/features/templates/service/templates", async () => ({
  ...(await vi.importActual<object>("@/features/templates/service/templates")),
  listTemplates: mocks.listTemplates,
}));
vi.mock("@/features/templates/actions/save-template", () => ({
  saveTemplateAction: vi.fn(),
}));
vi.mock("@/features/templates/actions/set-default-template", () => ({
  setDefaultTemplateAction: vi.fn(),
}));
vi.mock("@/features/templates/actions/upload-logo", () => ({
  uploadLogoAction: vi.fn(),
}));
vi.mock("@/features/settings/service/answer-defaults", () => ({
  loadAnswerDefaults: mocks.loadAnswerDefaults,
}));
vi.mock("@/features/settings/actions/save-answer-defaults", () => ({
  saveAnswerDefaultsAction: vi.fn(),
}));
vi.mock("@/features/settings/actions/set-locale", () => ({ setLocaleAction: vi.fn() }));
vi.mock("@/features/settings/actions/update-profile", () => ({
  updateProfileAction: vi.fn(),
}));

import { logger } from "@/lib/logger";
import SettingsPage from "./page";

const show = async (tab?: string) =>
  renderWithIntl(
    await SettingsPage({ searchParams: Promise.resolve(tab ? { tab } : {}) }),
  );
const sections = () =>
  screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAllowedUser.mockResolvedValue({
    status: "allowed",
    userId: "user-1",
    email: "sari@example.test",
    displayName: "Bu Sari",
  });
  mocks.runAsUser.mockImplementation((_db, _user, fn: (tx: unknown) => unknown) =>
    fn({ tx: true }),
  );
  mocks.listTemplates.mockResolvedValue([]);
  mocks.loadAnswerDefaults.mockResolvedValue({
    exactness: { kind: "round", places: 1 },
    unit: "optional",
  });
  mocks.loadAccountSettings.mockResolvedValue({
    name: "Bu Sari",
    email: "sari@example.test",
    schoolName: null,
    hasPassword: false,
  });
});
afterEach(cleanup);

describe("Settings", () => {
  it("opens on the account, with a tab for each part", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 1, name: "Pengaturan" })).toBeTruthy();
    const tabs = within(screen.getByRole("navigation", { name: "Bagian pengaturan" }));
    expect(tabs.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/settings?tab=account",
      "/settings?tab=templates",
      "/settings?tab=answers",
      "/settings?tab=language",
      "/settings?tab=delete",
    ]);
    expect(tabs.getByRole("link", { name: "Akun" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(sections()).toEqual(["Akun"]);
    expect(mocks.listTemplates).not.toHaveBeenCalled();
  });

  it.each([
    ["templates", "Templat dokumen"],
    ["answers", "Aturan jawaban"],
    ["language", "Bahasa"],
    ["delete", "Zona berbahaya"],
    ["billing", "Akun"],
  ])("shows only its own part for tab=%s", async (tab, heading) => {
    await show(tab);
    expect(sections()).toEqual([heading]);
  });

  it("reads the account and templates of the signed-in user only", async () => {
    await show();
    expect(mocks.requireAllowedUser).toHaveBeenCalledTimes(1);
    expect(mocks.loadAccountSettings).toHaveBeenCalledWith("user-1");
    await show("templates");
    // The templates are read under RLS as the same user.
    expect(mocks.runAsUser).toHaveBeenCalledWith(
      { db: true },
      "user-1",
      expect.any(Function),
    );
    expect(mocks.listTemplates).toHaveBeenCalledWith({ tx: true }, "user-1");
  });

  it("reads the answer defaults of the signed-in user, only on their tab", async () => {
    for (const tab of ["account", "templates", "language", "delete"]) {
      await show(tab);
      cleanup();
    }
    expect(mocks.loadAnswerDefaults).not.toHaveBeenCalled();
    await show("answers");
    expect(mocks.loadAnswerDefaults.mock.calls).toEqual([["user-1"]]);
    expect(
      screen.getByRole("link", { name: "Aturan jawaban" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("radio", { name: "1 desimal" })).toHaveProperty(
      "checked",
      true,
    );
    expect(mocks.listTemplates).toHaveBeenCalledTimes(1);
  });

  it("offers no form when the answer defaults cannot be read", async () => {
    mocks.loadAnswerDefaults.mockResolvedValue(null);
    await show("answers");
    expect(sections()).toEqual(["Aturan jawaban"]);
    expect(screen.getByRole("alert").textContent).toBe(
      "Aturan jawaban tidak bisa dimuat. Muat ulang halaman ini untuk mencoba lagi.",
    );
    expect(screen.queryByRole("button", { name: "Simpan aturan" })).toBeNull();
  });

  it("says the account could not be loaded, without a form, when reading it fails", async () => {
    mocks.loadAccountSettings.mockResolvedValue(null);
    for (const tab of ["account", "delete"]) {
      await show(tab);
      expect(screen.getByRole("alert").textContent).toContain(
        "Data akun tidak bisa dimuat.",
      );
      expect(screen.queryByLabelText("Nama lengkap")).toBeNull();
      expect(screen.queryByRole("button", { name: "Hapus akun" })).toBeNull();
      cleanup();
    }
  });

  it("keeps the page when the templates cannot be read, with a notice and no way to add one", async () => {
    const logged = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mocks.listTemplates.mockRejectedValue(new Error("relation does not exist"));
    await show("templates");
    expect(sections()).toEqual(["Templat dokumen"]);
    expect(screen.getByRole("alert").textContent).toBe(
      "Templat dokumen tidak bisa dimuat. Muat ulang halaman ini untuk mencoba lagi.",
    );
    expect(screen.queryByRole("button", { name: "Buat templat" })).toBeNull();
    // The error name only: a database message can carry the SQL parameters.
    expect(logged).toHaveBeenCalledWith(
      { module: "templates", err: { name: "Error", code: null } },
      "templates: could not list the templates",
    );
    logged.mockRestore();
  });
});
