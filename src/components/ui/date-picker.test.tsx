// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { IntlWrapper, renderWithIntl } from "@/test/intl";
import { DatePicker } from "./date-picker";

beforeEach(() => {
  // 1 Jan 2027 in Jakarta, still 31 Dec 2026 in UTC.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T20:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function inForm(picker: React.ReactNode) {
  renderWithIntl(
    <form aria-label="saring">
      <label htmlFor="day">Tanggal</label>
      {picker}
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form", { name: "saring" });
}

const field = () => screen.getByLabelText<HTMLInputElement>("Tanggal");
const posted = (form: HTMLFormElement) => new FormData(form).get("day");
const open = async (user = userEvent.setup()) => {
  await user.click(screen.getByRole("button", { name: "Pilih tanggal" }));
  return screen.findByRole("dialog", { name: "Pilih tanggal" });
};
const focused = () => document.activeElement?.getAttribute("aria-label");

describe("DatePicker", () => {
  it("shows the date as dd/mm/yyyy and posts yyyy-mm-dd", () => {
    const form = inForm(<DatePicker id="day" name="day" defaultValue="2026-12-01" />);
    expect(field().value).toBe("01/12/2026");
    expect(posted(form)).toBe("2026-12-01");
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });

  it("posts from the server render, before any script runs", () => {
    const html = renderToString(
      <IntlWrapper>
        <DatePicker name="day" defaultValue="2026-12-01" />
      </IntlWrapper>,
    );
    const page = document.createElement("div");
    page.innerHTML = html;
    expect(page.querySelector<HTMLInputElement>("input[name='day']")?.value).toBe(
      "2026-12-01",
    );
  });

  it.each([
    ["25/08/2026", "2026-08-25", "25/08/2026"],
    ["5-8-2026", "2026-08-05", "05/08/2026"],
    ["25082026", "2026-08-25", "25/08/2026"],
    ["besok", "besok", "besok"],
  ])("reads the typed text %j as day, month, year", async (typed, value, shown) => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    const form = inForm(<DatePicker id="day" name="day" onValueChange={onValueChange} />);
    await user.type(field(), typed);
    await user.tab();
    expect(posted(form)).toBe(value);
    expect(field().value).toBe(shown);
    expect(onValueChange).toHaveBeenLastCalledWith(value);
  });

  it("opens a calendar on the chosen month, Monday first, with today marked", async () => {
    inForm(<DatePicker id="day" name="day" />);
    const calendar = await open();
    // Today is taken in the viewer's time zone.
    expect(within(calendar).getByText("Januari 2027")).toBeTruthy();
    expect(within(calendar).getAllByRole("columnheader")[0].textContent).toBe("Sen");
    const today = within(calendar).getByRole("button", { name: "1 Januari 2027" });
    expect(today.getAttribute("aria-current")).toBe("date");
    await waitFor(() => {
      expect(document.activeElement).toBe(today);
    });
  });

  it("moves with the arrows, Home, End, PageUp and PageDown, and chooses with Enter", async () => {
    const user = userEvent.setup();
    const form = inForm(<DatePicker id="day" name="day" defaultValue="2026-12-16" />);
    await open(user);
    await waitFor(() => {
      expect(focused()).toBe("16 Desember 2026");
    });
    const steps: [string, string][] = [
      ["{ArrowRight}", "17 Desember 2026"],
      ["{ArrowDown}", "24 Desember 2026"],
      ["{ArrowLeft}", "23 Desember 2026"],
      ["{ArrowUp}", "16 Desember 2026"],
      ["{Home}", "14 Desember 2026"],
      ["{End}", "20 Desember 2026"],
      ["{PageDown}", "20 Januari 2027"],
      ["{PageUp}", "20 Desember 2026"],
      ["{Shift>}{PageDown}{/Shift}", "20 Desember 2027"],
    ];
    for (const [key, expected] of steps) {
      await user.keyboard(key);
      expect(focused(), key).toBe(expected);
    }
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(posted(form)).toBe("2027-12-20");
    expect(field().value).toBe("20/12/2027");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Pilih tanggal" }),
    );
  });

  it("keeps the day inside a shorter month", async () => {
    const user = userEvent.setup();
    inForm(<DatePicker id="day" name="day" defaultValue="2027-01-31" />);
    const calendar = await open(user);
    await user.click(within(calendar).getByRole("button", { name: "Bulan berikutnya" }));
    expect(within(calendar).getByText("Februari 2027")).toBeTruthy();
    expect(
      within(calendar).getByRole("button", { name: "28 Februari 2027" }).tabIndex,
    ).toBe(0);
    await user.click(within(calendar).getByRole("button", { name: "Bulan sebelumnya" }));
    expect(within(calendar).getByText("Januari 2027")).toBeTruthy();
  });

  it("clears with Hapus and takes today with Hari ini", async () => {
    const user = userEvent.setup();
    const form = inForm(<DatePicker id="day" name="day" defaultValue="2026-12-01" />);
    await user.click(within(await open(user)).getByRole("button", { name: "Hapus" }));
    expect(posted(form)).toBe("");
    expect(field().value).toBe("");
    await user.click(within(await open(user)).getByRole("button", { name: "Hari ini" }));
    expect(posted(form)).toBe("2027-01-01");
    expect(field().value).toBe("01/01/2027");
  });

  it("closes on Escape without changing the value", async () => {
    const user = userEvent.setup();
    const form = inForm(<DatePicker id="day" name="day" defaultValue="2026-12-01" />);
    await open(user);
    await user.keyboard("{ArrowRight}{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(posted(form)).toBe("2026-12-01");
  });

  it("carries the error link and locks while disabled", () => {
    inForm(<DatePicker id="day" aria-invalid aria-describedby="day-error" disabled />);
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().getAttribute("aria-describedby")).toBe("day-error");
    expect(field().disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Pilih tanggal" }).disabled,
    ).toBe(true);
  });

  it.each(["31/02/2026", "31/12/26"])(
    "says %j is not a date once the field is left, and holds the form",
    async (typed) => {
      const onSubmit = vi.fn((event: Event) => {
        event.preventDefault();
      });
      const user = userEvent.setup();
      const form = inForm(
        <>
          <DatePicker id="day" name="day" />
          <button type="submit">Terapkan</button>
        </>,
      );
      form.addEventListener("submit", onSubmit);
      await user.type(field(), typed);
      expect(screen.queryByText(/Tanggal tidak dikenali/)).toBeNull();
      await user.tab();
      const said = screen.getByText(/Tanggal tidak dikenali/);
      expect(field().getAttribute("aria-invalid")).toBe("true");
      expect(field().getAttribute("aria-describedby")).toBe(said.id);
      expect(field().value).toBe(typed);

      await user.click(screen.getByRole("button", { name: "Terapkan" }));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(field());

      await user.clear(field());
      await user.type(field(), "25/08/2026{Enter}");
      expect(screen.queryByText(/Tanggal tidak dikenali/)).toBeNull();
      expect(field().getAttribute("aria-invalid")).toBeNull();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    },
  );

  it("says it when Enter is pressed in the field", async () => {
    const user = userEvent.setup();
    inForm(
      <>
        <DatePicker id="day" name="day" />
        <button type="submit">Terapkan</button>
      </>,
    );
    await user.type(field(), "31/02/2026{Enter}");
    expect(screen.getByText(/Tanggal tidak dikenali/)).toBeTruthy();
  });

  it("leaves a controlled field's errors to its form", async () => {
    const user = userEvent.setup();
    inForm(<DatePicker id="day" name="day" value="2026-02-31" />);
    await user.click(field());
    await user.tab();
    expect(screen.queryByText(/Tanggal tidak dikenali/)).toBeNull();
    expect(field().validity.valid).toBe(true);
  });
});
