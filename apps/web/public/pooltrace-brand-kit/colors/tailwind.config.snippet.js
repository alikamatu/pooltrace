// tailwind.config.js — Tailwind v3 (colors resolve to CSS variables in colors/tokens.css, so dark mode is just `.dark`)
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "background": "var(--background)",
        "surface": "var(--surface)",
        "surface-raised": "var(--surface-raised)",
        "border": "var(--border)",
        "border-strong": "var(--border-strong)",
        "ink": "var(--ink)",
        "ink-secondary": "var(--ink-secondary)",
        "muted": "var(--muted)",
        "faint": "var(--faint)",
        "accent": "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "accent-soft": "var(--accent-soft)",
        "on-accent": "var(--on-accent)",
        "success": "var(--success)",
        "success-soft": "var(--success-soft)",
        "danger": "var(--danger)",
        "danger-soft": "var(--danger-soft)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
      borderRadius: { lg: "var(--radius)" },
    },
  },
};
