import { KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { t } from '../../i18n'

export interface DropdownOption<T extends string | number> {
  label: string;
  value: T;
}

interface DropdownProps<T extends string | number> {
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  ariaLabel?: string;
}

// Reusable custom dropdown used anywhere a native <select> would otherwise
// appear, so styling stays consistent with the rest of the design system
// (native selects render with the OS's own chrome and can't be themed).
// Keyboard: Enter/Space/↓ open on the selected option, ↑/↓/Home/End move,
// Enter picks, Escape or Tab closes and focus goes back to the button.
export default function Dropdown<T extends string | number>({
  options,
  value,
  onChange,
  className = "",
  size = "md",
  disabled = false,
  ariaLabel,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listId = useId();

  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const selected = options[selectedIndex];

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) optionRefs.current[selectedIndex]?.focus();
  }, [open, selectedIndex]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const onTriggerKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  };

  const onListKey = (event: KeyboardEvent) => {
    const current = optionRefs.current.findIndex((el) => el === document.activeElement);
    const move = (index: number) => optionRefs.current[(index + options.length) % options.length]?.focus();
    if (event.key === "ArrowDown") { event.preventDefault(); move(current + 1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(current - 1); }
    else if (event.key === "Home") { event.preventDefault(); move(0); }
    else if (event.key === "End") { event.preventDefault(); move(options.length - 1); }
    else if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "Tab") close(false);
  };

  const sizing = size === "sm" ? "min-h-10 px-3 py-1.5 text-sm" : "min-h-11 px-3 py-2 text-base";

  return (
    <div ref={containerRef} className={`relative inline-block max-w-full ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={onTriggerKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-surface text-left font-semibold text-ink transition-[border-color,transform] duration-150 ease-out enabled:hover:border-signal enabled:active:scale-[0.98] focus-visible:outline-offset-2 focus-visible:[outline-width:3px] disabled:opacity-55 motion-reduce:transition-none ${sizing}`}
      >
        <span className="min-w-0 truncate" title={selected?.label}>{selected?.label ?? t("Select...")}</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`shrink-0 text-text-2 transition-transform duration-150 ease-out motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && !disabled && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={onListKey}
          className="absolute right-0 z-20 mt-1.5 flex max-h-[min(20rem,60vh)] min-w-full w-max max-w-[min(28rem,90vw)] origin-top flex-col gap-0.5 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg custom-scrollbar"
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(el) => { optionRefs.current[index] = el; }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(option.value);
                  close();
                }}
                className={`flex min-h-10 items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-base font-semibold transition-colors duration-150 ease-out motion-reduce:transition-none ${isSelected ? "bg-signal-light text-signal" : "text-ink hover:bg-sky focus-visible:bg-sky"}`}
              >
                <span className="min-w-0">{option.label}</span>
                {isSelected && <Check size={16} aria-hidden="true" className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
