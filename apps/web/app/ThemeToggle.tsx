"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";
const KEY = "stokpilot.theme";

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    const initial: Theme =
      saved === "dark" || saved === "light"
        ? saved
        : matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    setTheme(initial);
    apply(initial);
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    apply(next);
    localStorage.setItem(KEY, next);
  }

  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      className="theme-switch"
      onClick={toggle}
      aria-checked={dark}
      aria-label="Mode gelap"
      title={dark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-icon switch-sun">☀</span>
        <span className="switch-icon switch-moon">☾</span>
        <span className="switch-knob">{dark ? "☾" : "☀"}</span>
      </span>
    </button>
  );
}
