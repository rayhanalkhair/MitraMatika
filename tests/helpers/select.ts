import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

type User = ReturnType<typeof userEvent.setup>;

/** Opens a Select or SearchableSelect and picks the option with that text. */
export async function chooseOption(
  control: HTMLElement,
  option: string | RegExp,
  user: User = userEvent.setup(),
): Promise<void> {
  await user.click(control);
  const list = await screen.findByRole("listbox");
  await user.click(within(list).getByRole("option", { name: option }));
}

/** The option texts a Select or SearchableSelect offers; closes it again. */
export async function optionsOf(
  control: HTMLElement,
  user: User = userEvent.setup(),
): Promise<string[]> {
  await user.click(control);
  const list = await screen.findByRole("listbox");
  const texts = within(list)
    .getAllByRole("option")
    .map((option) => option.textContent);
  await user.keyboard("{Escape}");
  return texts;
}
