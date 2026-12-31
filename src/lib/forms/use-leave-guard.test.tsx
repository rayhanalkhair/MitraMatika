// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useLeaveGuard } from "./use-leave-guard";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

// What a click on a link does while the form is dirty: whether the browser may follow it.
function follow(href: string) {
  window.history.replaceState(null, "", "/question-bank/new?a=1");
  const { result } = renderHook(() => useLeaveGuard(true));
  const link = document.createElement("a");
  link.href = href;
  document.body.append(link);
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  let followed = false;
  // Read after the guard, and stop jsdom from trying to navigate.
  link.addEventListener("click", (event) => {
    followed = !event.defaultPrevented;
    event.preventDefault();
  });
  act(() => {
    link.dispatchEvent(click);
  });
  return { followed, asked: result.current.href };
}

describe("useLeaveGuard", () => {
  it.each(["#main-content", "/question-bank/new?a=1#main-content"])(
    "lets %s through: it stays on the page",
    (href) => {
      expect(follow(href)).toEqual({ followed: true, asked: null });
    },
  );

  it.each([
    ["/question-bank", "/question-bank"],
    ["/question-bank#top", "/question-bank"],
    ["?a=2#main-content", "/question-bank/new?a=2"],
    ["/question-bank/new?a=1", "/question-bank/new?a=1"],
  ])("asks before %s", (href, asked) => {
    expect(follow(href)).toEqual({ followed: false, asked });
  });
});
