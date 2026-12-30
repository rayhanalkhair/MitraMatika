"use client";

import {
  createContext,
  useContext,
  useMemo,
  useTransition,
  type ReactNode,
  type TransitionStartFunction,
} from "react";

interface GradeSwitch {
  // True from the choice of a grade until its page has arrived.
  switching: boolean;
  startSwitch: TransitionStartFunction;
}

const GradeSwitchContext = createContext<GradeSwitch | null>(null);

/** Lets the topic list know that the grade selector is loading another grade's topics. */
export function GradeSwitchProvider({ children }: { children: ReactNode }) {
  const [switching, startSwitch] = useTransition();
  const value = useMemo(() => ({ switching, startSwitch }), [switching]);
  return (
    <GradeSwitchContext.Provider value={value}>{children}</GradeSwitchContext.Provider>
  );
}

export const useGradeSwitch = () => useContext(GradeSwitchContext);
