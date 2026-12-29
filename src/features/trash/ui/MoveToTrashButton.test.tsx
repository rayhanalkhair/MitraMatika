// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoveToTrashButton } from "./MoveToTrashButton";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./error-key", () => ({ useTrashErrorText: () => () => "" }));

const copy = {
  button: "Pindahkan ke Sampah",
  buttonLabel: "Pindahkan ke Sampah: Statistika",
  title: "t",
  description: "d",
  cancel: "Batal",
  confirm: "Pindahkan ke Sampah",
  working: "…",
};

afterEach(cleanup);

describe("MoveToTrashButton", () => {
  it.each([true, false])("reads red before any hover (compact: %s)", (compact) => {
    render(
      <MoveToTrashButton
        entity="question"
        onTrash={() => Promise.resolve({ ok: true })}
        copy={copy}
        compact={compact}
      />,
    );
    const button = screen.getByRole("button", { name: copy.buttonLabel });
    expect(button.className).toContain("text-destructive");
    expect(button.className).not.toContain("text-muted-foreground");
  });
});
