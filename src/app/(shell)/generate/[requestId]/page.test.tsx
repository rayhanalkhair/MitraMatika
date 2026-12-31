// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../../messages/id.json";

vi.mock("next-intl/server", () => ({
  getTranslations: (namespace: "generate") =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages, namespace })),
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/features/auth", () => ({
  requireAllowedUser: () => Promise.resolve({ userId: "u1" }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: () => Promise.resolve([{ params: {}, jobId: "j" }]),
}));
vi.mock("@/features/generation", () => ({ parseRequestSummary: () => undefined }));
vi.mock("@/features/generation/ui/RequestStatus", () => ({
  RequestStatus: () => null,
}));
vi.mock("@/features/review/ui/ReviewList", () => ({ ReviewList: () => null }));

import RequestPage from "./page";

afterEach(cleanup);

describe("request page", () => {
  it("offers the way back to Buat Soal beside the title, not under the list", async () => {
    renderWithIntl(
      await RequestPage({
        params: Promise.resolve({ requestId: "11111111-1111-4111-8111-111111111111" }),
        searchParams: Promise.resolve({}),
      }),
    );
    const title = screen.getByRole("heading", { level: 1 });
    const back = screen.getByRole("link", { name: "Kembali ke Buat Soal" });
    expect(back.getAttribute("href")).toBe("/generate");
    expect(title.parentElement?.parentElement?.contains(back)).toBe(true);
    expect(back.className).toContain("border");
    expect(back.className).toContain("min-h-11");
    expect(back.querySelector("svg.lucide-arrow-left")).not.toBeNull();
  });
});
