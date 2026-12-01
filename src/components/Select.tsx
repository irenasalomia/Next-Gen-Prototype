"use client";

import { useEffect, useId, useRef, useState } from "react";

export type Option = { value: string; label: string };

/**
 * A dark dropdown that matches the site, instead of the system menu (which on a Mac follows the
 * computer's own colours). Works with the keyboard: arrows to move, Enter to pick, Esc to close.
 */
export default function Select({ value, options, onChange, label, hideLabel, size = "md", id }: {
  value: string; options: Option[]; onChange: (v: string) => void; label: string; hideLabel?: boolean; size?: "sm" | "md" | "lg"; id?: string;
}) {
  const auto = useId();
  const base = id ?? `sel-${auto.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(Math.max(0, options.findIndex((o) => o.value === value)));
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    list.current?.focus();
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function pick(i: number) {
    setOpen(false);
    if (options[i] && options[i].value !== value) onChange(options[i].value);
    (root.current?.querySelector("button") as HTMLButtonElement | null)?.focus();
  }

  function onListKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); }
  }

  return (
    <div className={`select select-${size}`} ref={root}>
      <span id={`${base}-label`} className={hideLabel ? "sr-only" : "field"}>{label}</span>
      <button type="button" className="select-btn" aria-haspopup="listbox" aria-expanded={open}
        aria-labelledby={`${base}-label ${base}-btn`} id={`${base}-btn`}
        onClick={() => { setActive(Math.max(0, options.findIndex((o) => o.value === value))); setOpen((o) => !o); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); } }}>
        <span className="select-value">{current?.label ?? "Choose"}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul className="select-list" role="listbox" ref={list} tabIndex={-1} aria-labelledby={`${base}-label`}
          aria-activedescendant={`${base}-opt-${active}`} onKeyDown={onListKey}>
          {options.map((o, i) => (
            <li key={o.value} id={`${base}-opt-${i}`} data-i={i} role="option" aria-selected={o.value === value}
              className={i === active ? "active" : undefined} onMouseEnter={() => setActive(i)} onClick={() => pick(i)}>
              <span>{o.label}</span>
              {o.value === value && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
