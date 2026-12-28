import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { message } from "./format";

export interface Step {
  what: string;
  undo: () => Promise<unknown>;
  redo: () => Promise<unknown>;
}

export class Steps {
  private back: Step[] = [];
  private ahead: Step[] = [];
  private n = 0;
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  get = () => this.n;
  private changed() {
    this.n++;
    for (const fn of this.listeners) fn();
  }
  get canUndo() {
    return this.back.length > 0;
  }
  get canRedo() {
    return this.ahead.length > 0;
  }
  did(step: Step) {
    this.back = [...this.back.slice(-49), step];
    this.ahead = [];
    this.changed();
  }
  private line: Promise<unknown> = Promise.resolve();
  undo = () => (this.line = this.line.then(() => this.go("back")));
  redo = () => (this.line = this.line.then(() => this.go("ahead")));
  private async go(from: "back" | "ahead") {
    const step = this[from].at(-1);
    if (!step) return;
    try {
      await (from === "back" ? step.undo() : step.redo());
      this[from] = this[from].slice(0, -1);
      this[from === "back" ? "ahead" : "back"].push(step);
      toast(from === "back" ? `Undid: ${step.what}` : `Redid: ${step.what}`, { id: "steps", duration: 1800 });
    } catch (e) {
      this[from] = this[from].slice(0, -1);
      toast.error(message(e));
    } finally {
      this.changed();
    }
  }
}
export const StepsContext = createContext<Steps | null>(null);
export const useSteps = () => useContext(StepsContext);
export function useNewSteps() {
  const [steps] = useState(() => new Steps());
  useSyncExternalStore(steps.subscribe, steps.get);
  return steps;
}
export function useUndoKeys(undo: () => void, redo: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || (k !== "z" && k !== "y") || (e.target as Element).closest("input:not([type=range]), textarea, [role=dialog]")) return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) redo();
      else undo();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
}
