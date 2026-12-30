// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { chooseOption, optionsOf } from "@/test/select";
import { Select } from "./select";

afterEach(cleanup);

const options = [
  { value: "", label: "Semua" },
  { value: "8", label: "Kelas 8" },
  { value: "9", label: "Kelas 9" },
];

function inForm(select: React.ReactNode) {
  render(
    <form aria-label="saring">
      <label htmlFor="grade">Kelas</label>
      {select}
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form", { name: "saring" });
}

const control = () => screen.getByRole("combobox", { name: "Kelas" });
const posted = (form: HTMLFormElement) => new FormData(form).get("grade");

describe("Select", () => {
  it("is named by its visible label and shows the chosen option's text", () => {
    inForm(<Select id="grade" name="grade" options={options} defaultValue="8" />);
    expect(control().textContent).toBe("Kelas 8");
  });

  it("posts the default, then the chosen value, under its name", async () => {
    const onValueChange = vi.fn();
    const form = inForm(
      <Select
        id="grade"
        name="grade"
        options={options}
        defaultValue=""
        onValueChange={onValueChange}
      />,
    );
    expect(control().textContent).toBe("Semua");
    expect(posted(form)).toBe("");

    await chooseOption(control(), "Kelas 9");

    expect(posted(form)).toBe("9");
    expect(control().textContent).toBe("Kelas 9");
    expect(onValueChange).toHaveBeenCalledWith("9");
  });

  it("posts the value from the server render, before any script runs", () => {
    const html = renderToString(
      <Select name="grade" aria-label="Kelas" options={options} defaultValue="8" />,
    );
    const page = document.createElement("div");
    page.innerHTML = html;
    expect(page.querySelector<HTMLInputElement>("input[name='grade']")?.value).toBe("8");
    expect(page.textContent).toContain("Kelas 8");
  });

  it("opens and chooses with the keyboard, and returns focus to the control", async () => {
    const user = userEvent.setup();
    const form = inForm(
      <Select id="grade" name="grade" options={options} defaultValue="8" />,
    );
    await user.tab();
    expect(document.activeElement).toBe(control());

    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{Enter}");

    await waitFor(() => {
      expect(posted(form)).toBe("9");
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(control());
    });
  });

  it("closes on Escape without changing the value", async () => {
    const user = userEvent.setup();
    const form = inForm(
      <Select id="grade" name="grade" options={options} defaultValue="8" />,
    );
    await user.click(control());
    await screen.findByRole("listbox");

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    expect(posted(form)).toBe("8");
  });

  it("follows a controlled value", () => {
    const { rerender } = render(
      <Select aria-label="Kelas" options={options} value="8" />,
    );
    rerender(<Select aria-label="Kelas" options={options} value="9" />);
    expect(control().textContent).toBe("Kelas 9");
  });

  it("starts again from a new default", () => {
    const { rerender } = render(
      <Select aria-label="Kelas" options={options} defaultValue="8" />,
    );
    rerender(<Select aria-label="Kelas" options={options} defaultValue="" />);
    expect(control().textContent).toBe("Semua");
  });

  it("carries the error link", () => {
    inForm(
      <Select id="grade" options={options} aria-invalid aria-describedby="grade-error" />,
    );
    expect(control().getAttribute("aria-invalid")).toBe("true");
    expect(control().getAttribute("aria-describedby")).toBe("grade-error");
  });

  it("cannot be opened or posted while disabled", async () => {
    const form = inForm(
      <Select id="grade" name="grade" options={options} defaultValue="8" disabled />,
    );
    await userEvent.click(control());

    expect(screen.queryByRole("listbox")).toBeNull();
    expect((control() as HTMLButtonElement).disabled).toBe(true);
    expect(posted(form)).toBeNull();
  });

  it("lists grouped options under their group's name", async () => {
    render(
      <Select
        aria-label="Kelas"
        defaultValue=""
        options={[
          { value: "", label: "Semua" },
          { value: "a", label: "Aljabar", group: "Kelas 8" },
          { value: "g", label: "Geometri", group: "Kelas 9" },
        ]}
      />,
    );
    await userEvent.click(control());
    const group = await screen.findByRole("group", { name: "Kelas 9" });
    expect(within(group).getByRole("option", { name: "Geometri" })).toBeTruthy();
    expect(within(group).queryByRole("option", { name: "Aljabar" })).toBeNull();
  });

  // The CSP refuses a style element without the page's nonce.
  it("adds no style element when it opens", async () => {
    inForm(<Select id="grade" options={options} defaultValue="" />);

    await userEvent.click(control());
    await screen.findByRole("listbox");

    expect(document.querySelectorAll("style")).toHaveLength(0);
  });

  it("offers every option", async () => {
    inForm(<Select id="grade" options={options} defaultValue="" />);
    expect(await optionsOf(control())).toEqual(["Semua", "Kelas 8", "Kelas 9"]);
  });
});
