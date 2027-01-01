// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createRef, useState } from "react";
import { renderWithIntl } from "@/test/intl";
import { toAnswerRulesValue, type AnswerRulesValue } from "./answer-rules-form";
import { AnswerRulesFields } from "./AnswerRulesFields";

afterEach(cleanup);

type Props = Partial<Parameters<typeof AnswerRulesFields>[0]>;

function Harness({ value: initial, onChange, unit = "cm", ...props }: Props) {
  const [value, setValue] = useState<AnswerRulesValue>(
    initial ?? toAnswerRulesValue({ exactness: { kind: "exact" }, unit: "required" }),
  );
  return (
    <AnswerRulesFields
      {...props}
      unit={unit}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const show = (props: Props = {}) => renderWithIntl(<Harness {...props} />);
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const noRadio = (name: string) => screen.queryByRole("radio", { name });
const amount = () => screen.queryByRole("textbox", { name: "Selisih paling besar" });
const example = () =>
  [...document.querySelectorAll("[lang='id']")].map(
    (sentence) => sentence.parentElement?.textContent,
  );

describe("AnswerRulesFields", () => {
  it("offers the three ways under one legend, each with its explanation", () => {
    show();
    const group = within(screen.getByRole("group", { name: "Ketepatan jawaban" }));
    expect(
      group.getByRole("radio", {
        name: "Nilai tepat",
        description: "Jawaban siswa harus sama dengan kunci.",
      }),
    ).toHaveProperty("checked", true);
    expect(radio("Dibulatkan").checked).toBe(false);
    expect(
      screen.getByRole("radio", {
        name: "Boleh selisih",
        description: "Jawaban yang sedikit berbeda dari kunci tetap benar.",
      }),
    ).toBeTruthy();
    expect(noRadio("Tanpa aturan")).toBeNull();
    expect(noRadio("2 desimal")).toBeNull();
    expect(amount()).toBeNull();
  });

  it("offers no rule at all only when allowed", async () => {
    const onChange = vi.fn();
    show({ allowNone: true, onChange });
    await userEvent.click(radio("Tanpa aturan"));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "none" }));
    expect(screen.queryByRole("group", { name: "Satuan jawaban" })).toBeNull();
    expect(example()).toEqual([]);
  });

  it("unfolds the decimals under rounding, starting at two", async () => {
    show();
    await userEvent.click(radio("Dibulatkan"));
    expect(radio("2 desimal").checked).toBe(true);
    await userEvent.click(radio("Satuan terdekat"));
    expect(radio("Satuan terdekat").checked).toBe(true);
    expect(radio("1 desimal").checked).toBe(false);
    expect(radio("3 desimal").checked).toBe(false);
    expect(amount()).toBeNull();
  });

  it("works with the arrow keys", async () => {
    show();
    radio("Nilai tepat").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(radio("Dibulatkan").checked).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(radio("2 desimal"));
    await userEvent.keyboard("{ArrowRight}");
    expect(radio("3 desimal").checked).toBe(true);
    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{ArrowDown}");
    expect(radio("Boleh selisih").checked).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(amount());
  });

  it("keeps what was filled in while another choice is looked at", async () => {
    show();
    await userEvent.click(radio("Dibulatkan"));
    await userEvent.click(radio("1 desimal"));
    await userEvent.click(radio("Boleh selisih"));
    expect(noRadio("1 desimal")).toBeNull();
    await userEvent.type(amount()!, "0,5");
    expect(amount()!.getAttribute("inputmode")).toBe("decimal");
    await userEvent.click(radio("Dibulatkan"));
    expect(radio("1 desimal").checked).toBe(true);
    await userEvent.click(radio("Boleh selisih"));
    expect(amount()).toHaveProperty("value", "0,5");
  });

  it("asks whether the unit counts", async () => {
    const onChange = vi.fn();
    show({ onChange });
    const unit = within(screen.getByRole("group", { name: "Satuan jawaban" }));
    expect(unit.getByRole("radio", { name: "Harus ditulis" })).toHaveProperty(
      "checked",
      true,
    );
    await userEvent.click(unit.getByRole("radio", { name: "Boleh tidak ditulis" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ unit: "optional" }),
    );
    expect(example()).toEqual([
      "Contoh di kunci jawaban: Jawaban harus tepat. Satuan tidak wajib ditulis.",
    ]);
  });

  it("shows how the key and the paper will read, in Indonesian in every language", async () => {
    renderWithIntl(<Harness />, { locale: "en" });
    expect(example()).toEqual([
      "Example in the answer key: Jawaban harus tepat. Satuan wajib ditulis: cm.",
    ]);
    await userEvent.click(radio("Rounded"));
    expect(example()).toEqual([
      "Example in the answer key: Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm.",
      "Example on the question sheet: Bulatkan sampai 2 desimal.",
    ]);
  });

  it("leaves the paper's line out when the question asks for a rounding itself", async () => {
    show({ texts: ["Berapa rata-ratanya? Bulatkan sampai satu desimal."] });
    await userEvent.click(radio("Dibulatkan"));
    expect(example()).toEqual([
      "Contoh di kunci jawaban: Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm.",
    ]);
  });

  it("shows no example while the amount is not valid", async () => {
    show();
    await userEvent.click(radio("Boleh selisih"));
    expect(example()).toEqual([]);
    await userEvent.type(amount()!, "0,5");
    expect(example()).toEqual([
      "Contoh di kunci jawaban: Boleh selisih sampai 0,5. Satuan wajib ditulis: cm.",
    ]);
  });

  it("leaves the unit out altogether for a question without one", () => {
    show({ unit: "  " });
    expect(screen.queryByRole("group", { name: "Satuan jawaban" })).toBeNull();
    expect(example()).toEqual(["Contoh di kunci jawaban: Jawaban harus tepat."]);
  });

  it("ties the error to the amount and hands out its input", () => {
    const amountRef = createRef<HTMLInputElement>();
    show({
      value: { kind: "tolerance", places: 2, amount: "x", unit: "required" },
      amountError: "Tulis angka lebih dari 0, misalnya 0,5.",
      amountRef,
    });
    const input = screen.getByRole("textbox", {
      name: "Selisih paling besar",
      description: "Tulis angka lebih dari 0, misalnya 0,5. Misalnya 0,5.",
    });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(amountRef.current).toBe(input);
  });

  it("has no axe violations with a field unfolded (colour contrast excluded)", async () => {
    const { container } = show({ allowNone: true });
    await userEvent.click(radio("Boleh selisih"));
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
