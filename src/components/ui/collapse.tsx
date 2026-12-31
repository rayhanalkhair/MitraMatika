"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Content that folds open and shut. Closed content is out of reach at once and hidden when it has
 * finished leaving; with `unmount` it is removed then. Under a parent with a gap, give that gap as
 * `[--collapse-gap:...]` in `className`.
 */
export function Collapse({
  open,
  unmount = false,
  className,
  children,
  ...rest
}: Omit<ComponentProps<"div">, "hidden" | "ref"> & {
  open: boolean;
  unmount?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [wasOpen, setWasOpen] = useState(open);
  // What is open from the start does not unfold as the page loads.
  const [moved, setMoved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    setMoved(true);
    setLeaving(!open);
  }
  const present = open || leaving;

  useLayoutEffect(() => {
    if (!leaving) return;
    let current = true;
    const done = () => {
      if (current) setLeaving(false);
    };
    // None run without a browser, or when the teacher asks for less motion.
    const node = ref.current;
    const running = typeof node?.getAnimations === "function" ? node.getAnimations() : [];
    if (running.length === 0) done();
    else void Promise.allSettled(running.map((one) => one.finished)).then(done);
    return () => {
      current = false;
    };
  }, [leaving]);

  return (
    <div
      {...rest}
      ref={ref}
      hidden={!present}
      data-closed={open ? undefined : ""}
      data-moved={moved ? "" : undefined}
      className={cn("motion-collapse", className)}
    >
      <div inert={!open}>{unmount && !present ? null : children}</div>
    </div>
  );
}
