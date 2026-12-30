// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test/intl";
import { StimulusGroup } from "./StimulusGroup";

afterEach(cleanup);

const save = vi.hoisted(() => vi.fn());
const details = () =>
  screen.getByRole("group", { name: /Stimulus/ }).querySelector("details");
vi.mock("../actions/edit-stimulus", () => ({ editStimulusAction: save }));

const stimulus = { id: "s1", bodyMd: "Tarif parkir Rp2.000.", figure: null };
const members = [
  { questionId: "q1", rowVersion: 1 },
  { questionId: "q2", rowVersion: 3 },
];

function view(props: Partial<Parameters<typeof StimulusGroup>[0]> = {}) {
  const onSaved = vi.fn();
  renderWithIntl(
    <StimulusGroup
      stimulus={stimulus}
      from={5}
      to={8}
      members={members}
      editable
      onSaved={onSaved}
      {...props}
    >
      <li>Soal 5</li>
      <li>Soal 6</li>
    </StimulusGroup>,
  );
  return { onSaved };
}

beforeEach(() => {
  window.localStorage.clear();
  save.mockReset();
});

describe("StimulusGroup", () => {
  it("groups the questions under the stimulus and their numbers", () => {
    view();
    const group = screen.getByRole("group", { name: "Stimulus (soal 5–8)" });
    expect(within(group).getByText("Tarif parkir Rp2.000.")).toBeTruthy();
    expect(details()?.open).toBe(true);
    expect(within(group).getAllByRole("listitem")).toHaveLength(2);
  });

  it("starts folded once the teacher has seen it", () => {
    window.localStorage.setItem("mitramatika.review.stimulus.seen.s1", "1");
    view();
    expect(details()?.open).toBe(false);
    expect(screen.getByText("Soal 5").closest("details")).toBeNull();
  });

  it("saves a new text for every question of the set", async () => {
    save.mockResolvedValue({ ok: true });
    const { onSaved } = view();
    await userEvent.click(screen.getByRole("button", { name: "Ubah stimulus" }));
    const field = screen.getByRole("textbox", { name: "Teks stimulus" });
    await userEvent.clear(field);
    await userEvent.type(field, "Tarif Rp3.000.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan stimulus" }));
    expect(save).toHaveBeenCalledWith({
      stimulusId: "s1",
      members,
      bodyMd: "Tarif Rp3.000.",
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it("returns to the edit button when the form closes", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Ubah stimulus" }));
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Ubah stimulus" }),
    );
  });

  it("says why a save was refused and keeps the form open", async () => {
    save.mockResolvedValue({ ok: false, reason: "stale" });
    const { onSaved } = view();
    await userEvent.click(screen.getByRole("button", { name: "Ubah stimulus" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan stimulus" }));
    expect((await screen.findByRole("alert")).textContent).toContain("sudah berubah");
    expect(screen.getByRole("textbox", { name: "Teks stimulus" })).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("offers no edit while the request is still being written", () => {
    view({ editable: false });
    expect(screen.queryByRole("button", { name: "Ubah stimulus" })).toBeNull();
  });

  it("says so when the hour's edits are used up", async () => {
    save.mockResolvedValue({ ok: false, reason: "hourly_limit" });
    view();
    await userEvent.click(screen.getByRole("button", { name: "Ubah stimulus" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan stimulus" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "30 perubahan stimulus",
    );
  });
});
