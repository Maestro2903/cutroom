import { marked } from "@/lib/marks";
import { cx, Avatar } from "@/ui";

export function Pin({ at: [x, y], name, image, label, onClick, fresh, hue }: { at: [number, number]; name: string; image?: string | null; label: string; onClick?: () => void; fresh?: boolean; hue?: number }) {
  const left = x > 0.9;
  const under = y < 0.1;
  const corner = under ? (left ? "rounded-tr-[2px]" : "rounded-tl-[2px]") : left ? "rounded-br-[2px]" : "rounded-bl-[2px]";
  return (
    <button
      type="button"
      data-pin
      tabIndex={onClick ? 0 : -1}
      aria-label={label}
      title={onClick ? label : undefined}
      onClick={onClick}
      className={cx("arrive absolute z-10 rounded-full bg-mark p-[3px] shadow-[0_2px_10px_rgb(0_0_0/0.45)]", corner, !onClick && "pointer-events-none", fresh && "z-20")}
      style={{ ...(hue !== undefined && marked(hue)), left: `${x * 100}%`, top: `${y * 100}%`, translate: `${left ? "-100%" : "0"} ${under ? "0" : "-100%"}` }}
    >
      <Avatar name={name} image={image} size={22} mark={hue} />
    </button>
  );
}
