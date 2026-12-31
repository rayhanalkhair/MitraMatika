// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { holdAnimations } from "@/test/animations";
import { renderWithIntl } from "@/test/intl";
import { Modal } from "./modal";

afterEach(cleanup);

function Harness({
  confirmClose,
  keepMounted,
}: {
  confirmClose?: boolean;
  keepMounted?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Buat
      </button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Buat barang"
        confirmClose={confirmClose}
        keepMounted={keepMounted}
        footer={<button type="button">Simpan</button>}
      >
        <input aria-label="Nama" />
      </Modal>
    </>
  );
}

const opener = () => screen.getByRole("button", { name: "Buat" });
const dialog = () => screen.queryByRole("dialog", { name: "Buat barang" });
const openIt = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(opener());
  return screen.findByRole("dialog", { name: "Buat barang" });
};
const closed = () =>
  waitFor(() => {
    expect(dialog()).toBeNull();
  });

describe("Modal", () => {
  it("has a title, a close button, its body and its footer, and takes focus", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);
    const open = await openIt(user);
    expect(within(open).getByRole("heading", { name: "Buat barang" })).toBeTruthy();
    expect(within(open).getByLabelText("Nama")).toBeTruthy();
    expect(within(open).getByRole("button", { name: "Simpan" })).toBeTruthy();
    await waitFor(() => {
      expect(open.contains(document.activeElement)).toBe(true);
    });
    await user.click(within(open).getByRole("button", { name: "Tutup" }));
    await closed();
    await waitFor(() => {
      expect(document.activeElement).toBe(opener());
    });
  });

  it("closes on Escape without asking unless the page says so", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);
    await openIt(user);
    await user.keyboard("{Escape}");
    await closed();
  });

  it("asks before it drops unsaved input", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness confirmClose />);
    const open = await openIt(user);
    await user.type(within(open).getByLabelText("Nama"), "Peta");

    await user.keyboard("{Escape}");
    expect(within(open).getByRole("alert").textContent).toContain("belum disimpan");
    await user.click(within(open).getByRole("button", { name: "Kembali" }));
    expect(within(open).queryByRole("alert")).toBeNull();
    expect(within(open).getByLabelText<HTMLInputElement>("Nama").value).toBe("Peta");

    await user.click(within(open).getByRole("button", { name: "Tutup" }));
    await user.click(within(open).getByRole("button", { name: "Tutup tanpa menyimpan" }));
    await closed();
    // The question does not come back with the next opening.
    expect(within(await openIt(user)).queryByRole("alert")).toBeNull();
  });

  it("keeps its content alive while closed when asked to", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness keepMounted />);
    const open = await openIt(user);
    await user.type(within(open).getByLabelText("Nama"), "Peta");
    await user.keyboard("{Escape}");
    await closed();
    expect(screen.getByLabelText<HTMLInputElement>("Nama").value).toBe("Peta");
  });

  it("puts a dialog that is still leaving out of reach", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);
    const open = await openIt(user);
    const held = holdAnimations();
    try {
      await user.keyboard("{Escape}");
      expect(open.isConnected).toBe(true);
      expect(open.hasAttribute("inert")).toBe(true);
      expect(document.activeElement).toBe(opener());
      held.finish();
      await closed();
    } finally {
      held.restore();
    }
  });
});
