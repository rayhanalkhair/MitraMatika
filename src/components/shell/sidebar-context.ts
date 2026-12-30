"use client";

import { createContext, useContext } from "react";
import type { SidebarState } from "./sidebar-state";

// Where focus goes after a switch: the button that stands for the one that was pressed.
export const SIDEBAR_TOGGLE_ID = "sidebar-toggle";
export const SIDEBAR_SHOW_ID = "sidebar-show";

export const SidebarContext = createContext<{
  state: SidebarState;
  setState: (next: SidebarState) => void;
}>({ state: "full", setState: () => undefined });

export const useSidebar = () => useContext(SidebarContext);
