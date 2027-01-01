// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../../messages/id.json";

const mocks = vi.hoisted(() => ({
  requireAllowedUser: vi.fn(),
  listTopics: vi.fn(),
  loadAnswerDefaults: vi.fn(),
  form: vi.fn(),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: (namespace: "bank") =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages, namespace })),
}));
vi.mock("@/features/auth", () => ({ requireAllowedUser: mocks.requireAllowedUser }));
vi.mock("@/features/curriculum", () => ({
  getCurriculum: () => ({ listTopics: mocks.listTopics }),
}));
vi.mock("@/features/settings", () => ({
  loadAnswerDefaults: mocks.loadAnswerDefaults,
}));
vi.mock("@/features/review/ui/NewQuestionForm", () => ({
  NewQuestionForm: (props: unknown) => {
    mocks.form(props);
    return null;
  },
}));

import NewQuestionPage from "./page";

const show = async () => renderWithIntl(await NewQuestionPage());

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAllowedUser.mockResolvedValue({ userId: "user-1" });
  mocks.listTopics.mockResolvedValue([
    { id: "t", grade: 8, title: "SPLDV", element: { name: "Aljabar" } },
  ]);
});
afterEach(cleanup);

describe("New question page", () => {
  it.each([
    ["the teacher's default", { exactness: { kind: "exact" }, unit: "optional" }],
    ["null when the default cannot be loaded", null],
  ])("hands the form %s", async (_name, rules) => {
    mocks.loadAnswerDefaults.mockResolvedValue(rules);
    await show();
    expect(mocks.loadAnswerDefaults.mock.calls).toEqual([["user-1"]]);
    expect(mocks.form).toHaveBeenCalledWith(
      expect.objectContaining({ answerDefaults: rules }),
    );
  });
});
