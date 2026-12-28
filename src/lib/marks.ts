import type { CSSProperties } from "react";

export const MARKS = ["#4285F4", "#EA4335", "#FBBC04", "#34A853", "#F439A0", "#24C1E0", "#FA7B17", "#AF5CF7"];

export const marked = (hue: number, more?: CSSProperties): CSSProperties => ({ "--mark": MARKS[hue % MARKS.length], ...more }) as CSSProperties;
