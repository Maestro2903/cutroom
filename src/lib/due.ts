const DAY = 86_400_000;
export const dueDay = (at: number) => new Date(at - DAY / 2);
export const endOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
export function due(at: number, done = false): { text: string; late: boolean; soon: boolean } {
  const day = dueDay(at);
  const days = Math.round((new Date(day).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
  const date = day.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(day.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
  const text = days === 0 ? "today" : days === 1 ? "tomorrow" : days === -1 ? "yesterday" : days > 1 && days < 7 ? day.toLocaleDateString(undefined, { weekday: "long" }) : date;
  return { text, late: !done && days < 0, soon: !done && (days === 0 || days === 1) };
}
