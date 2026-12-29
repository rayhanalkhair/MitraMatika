"use client";

import { createContext, useContext } from "react";
import type { SidebarState } from "./sidebar-state";

export const SidebarContext = createContext<{
  state: SidebarState;
  setState: (next: SidebarState) => void;
}>({ state: "full", setState: () => undefined });

export const useSidebar = () => useContext(SidebarContext);
