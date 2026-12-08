// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { McOptions } from "./mc";

afterEach(cleanup);

const question = {
  options: [
    { label: "A" as const, textMd: "3" },
    { label: "B" as const, textMd: "4" },
    { label: "C" as const, textMd: "5" },
    { label: "D" as const, textMd: "6" },
  ],
  correctLabel: "B" as const,
};

describe("McOptions", () => {
  it.each([false, true])(
    "lists the four options and marks only the key (compact: %s)",
    (compact) => {
      renderWithIntl(<McOptions question={question} compact={compact} />);
      const list = screen.getByRole("list", { name: "Pilihan jawaban" });
      const items = screen.getAllByRole("listitem");
      expect(list.children).toHaveLength(4);
      expect(items.map((item) => item.textContent)).toEqual([
        "A.3",
        "B.4Kunci jawaban",
        "C.5",
        "D.6",
      ]);
    },
  );
});
