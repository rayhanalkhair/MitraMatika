// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { IntlWrapper, renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";
import { ListSelect, SearchableSelect } from "./combobox";

afterEach(cleanup);

const options = [
  { value: "", label: "Semua" },
  { value: "t1", label: "Bilangan berpangkat", group: "Kelas 8" },
  { value: "t2", label: "Teorema Pythagoras", group: "Kelas 8" },
  { value: "t3", label: "Persamaan kuadrat", group: "Kelas 9" },
];

function inForm(select: React.ReactNode) {
  renderWithIntl(
    <form aria-label="saring">
      <label htmlFor="topic">Topik</label>
      {select}
    </form>,
  );
  return screen.getByRole<HTMLFormElement>("form", { name: "saring" });
}

const control = () => screen.getByRole("combobox", { name: "Topik" });
const posted = (form: HTMLFormElement) => new FormData(form).get("topicId");
const search = () => screen.findByRole("combobox", { name: "Cari pilihan" });
const shown = () =>
  within(screen.getByRole("listbox"))
    .queryAllByRole("option")
    .map((option) => option.textContent);

describe("SearchableSelect", () => {
  it("is named by its visible label and shows the chosen option's text", () => {
    inForm(<SearchableSelect id="topic" options={options} defaultValue="t2" />);
    expect(control().textContent).toBe("Teorema Pythagoras");
  });

  it("filters by what is typed, keeps the groups and posts the chosen value", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const form = inForm(
      <SearchableSelect
        id="topic"
        name="topicId"
        options={options}
        defaultValue=""
        onValueChange={onValueChange}
      />,
    );
    expect(posted(form)).toBe("");

    await user.click(control());
    await user.type(await search(), "kuadrat");

    expect(shown()).toEqual(["Persamaan kuadrat"]);
    expect(screen.getByRole("group", { name: "Kelas 9" })).toBeTruthy();
    await user.click(screen.getByRole("option", { name: "Persamaan kuadrat" }));
    await waitFor(() => {
      expect(posted(form)).toBe("t3");
    });
    expect(control().textContent).toBe("Persamaan kuadrat");
    expect(onValueChange).toHaveBeenCalledWith("t3");
  });

  it("is filtered and chosen with the keyboard, and returns focus", async () => {
    const user = userEvent.setup();
    const form = inForm(
      <SearchableSelect id="topic" name="topicId" options={options} defaultValue="" />,
    );
    await user.tab();
    await user.keyboard("{Enter}");
    const box = await search();
    await waitFor(() => {
      expect(document.activeElement).toBe(box);
    });
    await user.keyboard("pytha{ArrowDown}{Enter}");

    await waitFor(() => {
      expect(posted(form)).toBe("t2");
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(control());
    });
  });

  it("says so when nothing matches", async () => {
    const user = userEvent.setup();
    inForm(<SearchableSelect id="topic" options={options} defaultValue="" />);
    await user.click(control());

    await user.type(await search(), "zzz");

    expect(shown()).toEqual([]);
    expect(screen.getByText("Tidak ada yang cocok")).toBeTruthy();
  });

  it("takes a choice through the test helper", async () => {
    const form = inForm(
      <SearchableSelect id="topic" name="topicId" options={options} defaultValue="" />,
    );
    await chooseOption(control(), "Bilangan berpangkat");
    await waitFor(() => {
      expect(posted(form)).toBe("t1");
    });
  });

  it("posts the value from the server render", () => {
    const html = renderToString(
      <IntlWrapper>
        <SearchableSelect
          name="topicId"
          aria-label="Topik"
          options={options}
          defaultValue="t2"
        />
      </IntlWrapper>,
    );
    const page = document.createElement("div");
    page.innerHTML = html;
    expect(page.querySelector<HTMLInputElement>("input[name='topicId']")?.value).toBe(
      "t2",
    );
  });

  it("carries the error link and can be disabled", () => {
    const form = inForm(
      <SearchableSelect
        id="topic"
        name="topicId"
        options={options}
        defaultValue="t1"
        aria-invalid
        aria-describedby="topic-error"
        disabled
      />,
    );
    expect(control().getAttribute("aria-invalid")).toBe("true");
    expect(control().getAttribute("aria-describedby")).toBe("topic-error");
    expect((control() as HTMLButtonElement).disabled).toBe(true);
    expect(posted(form)).toBeNull();
  });
});

describe("ListSelect", () => {
  const listOf = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      value: String(index),
      label: `Bagian ${String(index + 1)}`,
    }));

  it.each([
    [8, false],
    [9, true],
  ])("with %i options offers a search box: %s", async (count, searchable) => {
    renderWithIntl(
      <ListSelect aria-label="Topik" options={listOf(count)} defaultValue="0" />,
    );

    await userEvent.click(control());
    await screen.findByRole("listbox");

    expect(screen.queryByRole("combobox", { name: "Cari pilihan" }) !== null).toBe(
      searchable,
    );
  });
});
