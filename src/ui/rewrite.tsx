import { useState } from "react";
import { Button, cx } from ".";

export function Rewrite({ label, value, onSave, onCancel, className }: { label: string; value: string; onSave: (v: string) => void; onCancel: () => void; className?: string }) {
  const [text, setText] = useState(value);
  const ready = text.trim() !== "" && text.trim() !== value;
  return (
    <div className={cx("mt-1 w-full", className)}>
      <textarea
        ref={(el) => { if (el && !el.dataset.ready) { el.dataset.ready = "1"; el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }}
        value={text}
        maxLength={4000}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ready) onSave(text.trim());
            else onCancel();
          }
        }}
        className="inset-field block w-full resize-none rounded-[16px] px-3 py-2 [field-sizing:content]"
      />
      <span className="mt-1.5 flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button><Button size="sm" disabled={!ready} onClick={() => onSave(text.trim())}>Save</Button></span>
    </div>
  );
}
