import { MARKS } from "@/lib/marks";
import { Avatar as BaseAvatar } from "@base-ui/react/avatar";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { ContextMenu as BaseContext } from "@base-ui/react/context-menu";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Tooltip } from "@base-ui/react/tooltip";
import { ArrowUp, Check, ChevronDown, Minus, MoveHorizontal, Plus, RotateCcw, Scissors, X, Gauge, EyeOff, type LucideIcon } from "lucide-react";
import { useCallback, useId, useRef, type ComponentProps, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { Loader } from "./load";
import { useSlide } from "./slide";
import type { ReviewState } from "@shared/api";
import type { ChangeType } from "@shared/timeline";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

const variants = {
  primary: "metal",
  secondary: "ctl !text-ink",
  ghost: "text-soft transition-colors hover:bg-fill hover:text-ink",
  danger: "bg-[#d9463f] text-white transition-colors hover:bg-[#e5564e] disabled:!bg-white/[0.07] disabled:!text-faint disabled:!opacity-100 aria-busy:!bg-[#d9463f] aria-busy:!text-white",
};
type ButtonProps = ComponentProps<"button"> & { variant?: keyof typeof variants; size?: "sm" | "md" | "lg"; busy?: boolean };
export const buttonClass = (variant: keyof typeof variants = "secondary", size: "sm" | "md" | "lg" = "md") =>
  cx(
    "cap inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-medium disabled:pointer-events-none disabled:opacity-45",
    size === "sm" ? "h-[30px] px-3.5 text-[13px]" : size === "lg" ? "h-11 px-5 text-[14px]" : "h-[34px] px-4 text-[14px]",
    variants[variant],
  );
export function Button({ variant, size, busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx(buttonClass(variant, size), busy && "relative", className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy && <span className="absolute inset-0 grid place-items-center"><Loader size={15} now /></span>}
      {busy ? <span className="contents text-transparent">{children}</span> : children}
    </button>
  );
}

export function IconButton({ label, keys, active, className, children, ...rest }: ComponentProps<"button"> & { label: string; keys?: string; active?: boolean }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={active}
            className={cx(
              "grid size-[30px] shrink-0 place-items-center rounded-full disabled:pointer-events-none disabled:opacity-40",
              active ? "bg-white/14 text-ink" : "text-soft transition-colors hover:bg-fill-hover hover:text-ink data-[popup-open]:bg-fill-hover data-[popup-open]:text-ink",
              className,
            )}
            {...rest}
          >
            {children}
          </button>
        }
      />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={7} className="z-50">
          <Tooltip.Popup className="pop flex items-center gap-2 !rounded-full px-3 py-1 text-[13px]">
            {label}
            {keys && <kbd className="font-sans text-faint">{keys}</kbd>}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
export const TooltipProvider = Tooltip.Provider;

const initials = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ([words[0], words.length > 1 ? words.at(-1) : ""].map((w) => (w ? [...w][0] : "")).join("") || "?").toUpperCase();
};
export function Avatar({ name, image, size = 24, mark }: { name: string; image?: string | null; size?: number; mark?: number }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <BaseAvatar.Root className="inline-grid shrink-0 select-none place-items-center overflow-hidden rounded-full align-middle" style={{ width: size, height: size, background: mark === undefined ? `oklch(0.42 0.075 ${hue})` : MARKS[mark % MARKS.length] }}>
      {image && <BaseAvatar.Image src={image} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />}
      <BaseAvatar.Fallback className={cx("font-semibold leading-none", mark === undefined ? "text-white/90" : "text-ground")} style={{ fontSize: size * (initials(name).length > 1 ? 0.36 : 0.42) }}>
        {initials(name)}
      </BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}

const WIDTHS = { ask: 380, form: 460, wide: 520, sheet: 720 };

export function Dialog({ open, onOpenChange, title, description, children, size = "form", close, quiet }: { quiet?: boolean; close?: boolean; open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: ReactNode; children?: ReactNode; size?: keyof typeof WIDTHS }) {
  const popup = useRef<HTMLDivElement>(null);
  const watch = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const look = () => el.toggleAttribute("data-more", el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    const seen = new ResizeObserver(look);
    seen.observe(el);
    for (const kid of el.children) seen.observe(kid);
    el.addEventListener("scroll", look, { passive: true });
    look();
    return () => (seen.disconnect(), el.removeEventListener("scroll", look));
  }, []);
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/55 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <BaseDialog.Popup
          ref={popup}
          initialFocus={(how) => (how === "touch" || quiet ? null : popup.current?.querySelector<HTMLElement>("[data-body] input:not([type=file]):not([type=hidden]):not(:disabled), [data-body] textarea:not(:disabled)")) ?? popup.current}
          finalFocus={(how) => how === "keyboard"}
          className="pop rim [--surface:var(--color-dialog)] fixed left-1/2 top-[47%] z-40 flex max-h-[min(760px,calc(100dvh-64px))] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden !rounded-[20px] !bg-dialog outline-none max-sm:!inset-x-0 max-sm:!bottom-0 max-sm:!top-auto max-sm:w-full max-sm:!max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:!rounded-b-none"
          style={{ maxWidth: WIDTHS[size] }}
        >
          <header className="flex shrink-0 items-start gap-3 px-6 pb-4 pt-[22px]">
            <div className="min-w-0 flex-1">
              <BaseDialog.Title className="text-[16px] leading-6 tracking-[-0.015em] [overflow-wrap:anywhere]">{title}</BaseDialog.Title>
              {description && <BaseDialog.Description className="mt-1 text-[14px] leading-5 text-soft [text-wrap:pretty]">{description}</BaseDialog.Description>}
            </div>
            {close && (
              <BaseDialog.Close aria-label="Close" className="-mr-2 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-fill-hover hover:text-ink">
                <X size={17} />
              </BaseDialog.Close>
            )}
          </header>
          <div ref={watch} data-body className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-6 has-[[data-foot]]:pb-0">{children}</div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export const Foot = ({ children, onCancel, left }: { children: ReactNode; onCancel?: () => void; left?: ReactNode }) => (
  <div data-foot className="foot sticky bottom-0 z-10 -mx-6 mt-2 flex items-center gap-1.5 bg-dialog px-6 pb-5 pt-4 max-sm:pb-[max(16px,env(safe-area-inset-bottom))]">
    {left}
    <span className="flex-1" />
    {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
    {children}
  </div>
);

export interface Item {
  label: ReactNode;
  icon?: ReactNode;
  hint?: ReactNode;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}
const backTo = (how: string) => how === "keyboard";
const MenuBody = ({ items }: { items: (Item | "line")[] }) => (
  <BaseMenu.Popup finalFocus={backTo} className="pop max-h-[60vh] min-w-48 max-w-80 overflow-y-auto p-1 outline-none">
    {items.map((item, i) =>
      item === "line" ? (
        <BaseMenu.Separator key={i} className="mx-2 my-1 h-px bg-line" />
      ) : (
        <BaseMenu.Item
          key={i}
          disabled={item.disabled}
          onClick={item.onSelect}
          className={cx("flex min-h-9 select-none items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-fill-hover", item.danger ? "text-removed" : "text-ink")}
        >
          {item.icon && <span className="grid size-4 shrink-0 place-items-center">{item.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.hint && <span className="shrink-0 text-[12px] text-faint">{item.hint}</span>}
          {item.checked && <Check size={14} className="shrink-0" />}
        </BaseMenu.Item>
      ),
    )}
  </BaseMenu.Popup>
);
export function RightClick({ items, children, className, onOpen }: { items: (Item | "line")[]; children: ReactNode; className?: string; onOpen?: (e: MouseEvent) => void }) {
  return (
    <BaseContext.Root>
      <BaseContext.Trigger className={className} onContextMenuCapture={(e) => onOpen?.(e.nativeEvent)}>{children}</BaseContext.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner className="z-50"><MenuBody items={items} /></BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseContext.Root>
  );
}
export function Menu({ trigger, items, align = "end" }: { trigger: ReactElement<Record<string, unknown>>; items: (Item | "line")[]; align?: "start" | "end" }) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner align={align} sideOffset={6} className="z-50">
          <MenuBody items={items} />
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

export function Slider({ label, value, min, max, step, onChange, onCommit, reset, className }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; onCommit?: (v: number) => void; reset?: number; className?: string }) {
  const p = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const latest = useRef(value);
  return (
    <span className={cx("relative flex h-6 items-center", className)} onDoubleClick={reset === undefined ? undefined : () => { latest.current = reset; onChange(reset); onCommit?.(reset); }}>
      <span className="absolute inset-x-0 h-1 overflow-hidden rounded-full bg-white/12"><i className="absolute inset-y-0 left-0 rounded-full bg-white/80" style={{ width: `${p * 100}%` }} /></span>
      <i className="knob pointer-events-none absolute size-3.5 -translate-x-1/2" style={{ left: `calc(7px + (100% - 14px) * ${p})` }} />
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => { latest.current = e.target.valueAsNumber; onChange(latest.current); }} onPointerUp={() => onCommit?.(latest.current)} onKeyUp={() => onCommit?.(latest.current)} className="absolute inset-0 w-full cursor-pointer opacity-0" />
    </span>
  );
}

export const SendButton = ({ label, ready, title }: { label: string; ready: boolean; title?: string }) => (
  <button type="submit" aria-label={label} title={title} disabled={!ready} className={cx("grid size-8 shrink-0 place-items-center rounded-[8px]", ready ? "metal" : "bg-white/[0.07] text-faint")}><ArrowUp size={16} strokeWidth={2.4} /></button>
);

export function Switch({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="group/switch flex min-h-10 w-full items-center gap-4 text-left disabled:opacity-45">
      <span className="min-w-0 flex-1"><span className="block">{label}</span>{hint && <span className="block text-[13px] text-faint">{hint}</span>}</span>
      <span className={cx("relative h-[22px] w-9 shrink-0 rounded-full transition-colors duration-200", on ? "bg-ink" : "bg-white/[0.16] group-hover/switch:bg-white/[0.22]")}>
        <i className={cx("absolute left-[3px] top-[3px] size-4 rounded-full transition-[transform,background-color] duration-200 ease-out", on ? "translate-x-[14px] bg-ground" : "bg-white/85")} />
      </span>
    </button>
  );
}
export const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex min-h-10 items-center gap-4"><span className="min-w-0 flex-1">{label}</span>{children}</div>;

const control = "inset-field w-full rounded-[10px] px-3 text-ink";
export function Field({ label, hint, bare, ...rest }: ComponentProps<"input"> & { label: string; hint?: string; bare?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={bare ? "sr-only" : "mb-1.5 block text-[13px] font-medium text-soft"}>{label}</label>
      <input id={id} placeholder={bare ? label : undefined} aria-describedby={hint ? `${id}h` : undefined} {...rest} className={cx(control, "h-10")} />
      {hint && <p id={`${id}h`} className="mt-1.5 text-[13px] text-faint">{hint}</p>}
    </div>
  );
}
export function Area({ label, ...rest }: ComponentProps<"textarea"> & { label: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-soft">{label}</label>
      <textarea id={id} rows={3} {...rest} className={cx(control, "resize-none py-2.5")} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  const { box, bar } = useSlide<HTMLDivElement>();
  return (
    <div ref={box} role="radiogroup" aria-label={label} onKeyDown={arrows} className="tray cap relative flex">
      <i ref={bar} aria-hidden className="slide cap bg-white/[0.1] shadow-[inset_0_0.5px_0_rgb(255_255_255/0.12),inset_0_0_0_0.5px_rgb(255_255_255/0.14),0_1px_3px_rgb(0_0_0/0.3)]" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          data-on={value === o.value || undefined}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={cx("relative flex h-7 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors duration-200", value === o.value ? "text-ink" : "text-soft hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const flat = "grid size-[30px] shrink-0 place-items-center rounded-full text-soft transition-colors hover:bg-fill-hover hover:text-ink data-[popup-open]:bg-fill-hover data-[popup-open]:text-ink";

const arrows = (e: KeyboardEvent<HTMLElement>) => {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const next = all[(all.indexOf(e.target as HTMLElement) + by + all.length) % all.length];
  e.preventDefault();
  e.stopPropagation();
  next?.focus();
  next?.click();
};

export function Tabs<T extends string>({ value, options, onChange, label, large, line }: { line?: boolean; value: T; options: { value: T; label: ReactNode; count?: number; mark?: number }[]; onChange: (v: T) => void; label: string; large?: boolean }) {
  const { box, bar } = useSlide<HTMLDivElement>();
  return (
    <div ref={box} role="radiogroup" aria-label={label} onKeyDown={arrows} className={cx("relative flex", large ? "gap-5" : "gap-x-[clamp(10px,3.6cqw,16px)]")}>
      {line && <i ref={bar} aria-hidden className="slide after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:rounded-full after:bg-ink" />}
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} data-on={value === o.value || undefined} tabIndex={value === o.value ? 0 : -1} onClick={() => onChange(o.value)} className={cx("relative rounded-[6px] transition-colors focus-visible:outline-offset-[5px]", large ? "text-[16px] font-medium leading-8 tracking-[-0.022em]" : line ? "h-9 font-medium duration-200" : "h-8 font-medium", value === o.value ? "text-ink" : "text-faint hover:text-soft")}>
          {o.label}
          {Boolean(o.mark) && <span className="tc arrive absolute left-full top-[3px] z-10 -ml-0.5 min-w-[18px] rounded-full bg-wax px-1 text-center text-[11px] font-semibold leading-[18px] text-ground">{Math.min(99, o.mark!)}</span>}
          {o.count !== undefined && <span className="tc ml-1.5 font-normal text-faint">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <h2 className="text-[16px]">{title}</h2>
      {children && <p className="mt-1.5 max-w-sm text-soft [text-wrap:balance]">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const Spinner = () => (
  <div className="grid min-h-60 place-items-center text-faint" role="status" aria-label="Loading">
    <Loader size={22} />
  </div>
);

export function StateLabel({ state }: { state: ReviewState }) {
  if (state === "open") return null;
  const ok = state === "approved";
  return (
    <span className={cx("inline-flex items-center gap-1 text-[14px] font-medium", ok ? "text-added" : "text-trimmed")}>
      {ok ? <Check size={14} strokeWidth={2.5} /> : <RotateCcw size={13} strokeWidth={2.5} />}
      {ok ? "Approved" : "Changes requested"}
    </span>
  );
}

export const changeStyle: Record<ChangeType, { label: string; color: string; icon: LucideIcon }> = {
  added: { label: "Added", color: "var(--color-added)", icon: Plus },
  removed: { label: "Removed", color: "var(--color-removed)", icon: Minus },
  trimmed: { label: "Trimmed", color: "var(--color-trimmed)", icon: Scissors },
  moved: { label: "Moved", color: "var(--color-moved)", icon: MoveHorizontal },
  retimed: { label: "Speed", color: "var(--color-retimed)", icon: Gauge },
  toggled: { label: "Toggled", color: "var(--color-soft)", icon: EyeOff },
};

export function Select<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; className?: string }) {
  return (
    <Menu
      align="start"
      trigger={<button type="button" aria-label={`${label}: ${options.find(([v]) => v === value)?.[1] ?? value}`} className={cx("inset-field cap flex h-[34px] items-center gap-2 pl-4 pr-3 text-left", className)}><span className="min-w-0 flex-1 truncate">{options.find(([v]) => v === value)?.[1] ?? value}</span><ChevronDown size={14} className="shrink-0 text-faint" /></button>}
      items={options.map(([v, name]) => ({ label: name, checked: v === value, onSelect: () => onChange(v) }))}
    />
  );
}
