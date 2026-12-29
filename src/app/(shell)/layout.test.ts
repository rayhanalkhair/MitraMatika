import { afterEach, describe, expect, it, vi } from "vitest";

const { requireAllowedUserMock, cookieMock, AppShellStub } = vi.hoisted(() => ({
  requireAllowedUserMock: vi.fn(),
  cookieMock: vi.fn(),
  AppShellStub: () => null,
}));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: cookieMock }),
}));
vi.mock("@/features/auth/service/guard", () => ({
  requireAllowedUser: requireAllowedUserMock,
}));
vi.mock("@/components/shell/AppShell", () => ({ AppShell: AppShellStub }));

import ShellLayout from "./layout";

afterEach(() => {
  vi.clearAllMocks();
  requireAllowedUserMock.mockReset();
  cookieMock.mockReset();
});

describe("ShellLayout", () => {
  it("rejects with the guard's redirect and renders nothing when access is refused", async () => {
    requireAllowedUserMock.mockRejectedValue(new Error("NEXT_REDIRECT:/sign-in"));
    await expect(ShellLayout({ children: null })).rejects.toThrow(
      "NEXT_REDIRECT:/sign-in",
    );
  });

  it("renders the app shell around the children for an allowed user", async () => {
    requireAllowedUserMock.mockResolvedValue({
      status: "allowed",
      userId: "user-1",
      email: "teacher@example.test",
      displayName: null,
    });
    const children = "page content";
    const element = await ShellLayout({ children });
    expect(element.type).toBe(AppShellStub);
    expect((element.props as { children: unknown }).children).toBe(children);
  });

  it("passes the user name and email to the app shell", async () => {
    requireAllowedUserMock.mockResolvedValue({
      status: "allowed",
      userId: "user-1",
      email: "teacher@example.test",
      displayName: "Bu Guru",
    });
    const element = await ShellLayout({ children: null });
    expect((element.props as { user: unknown }).user).toEqual({
      name: "Bu Guru",
      email: "teacher@example.test",
    });
  });

  it.each([
    ["icons", "icons"],
    ["hidden", "hidden"],
    ["junk", "full"],
    [undefined, "full"],
  ])("hands the sidebar cookie %s to the app shell as %s", async (value, state) => {
    requireAllowedUserMock.mockResolvedValue({ status: "allowed" });
    cookieMock.mockImplementation((name: string) =>
      name === "mm_sidebar" && value !== undefined ? { value } : undefined,
    );
    const element = await ShellLayout({ children: null });
    expect((element.props as { sidebar: unknown }).sidebar).toBe(state);
  });

  it("calls the guard exactly once per render", async () => {
    requireAllowedUserMock.mockResolvedValue({ status: "allowed" });
    await ShellLayout({ children: null });
    expect(requireAllowedUserMock).toHaveBeenCalledTimes(1);
  });
});
