/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "var(--paper)",
        surface: "var(--surface)",
        sunken: "var(--sunken)",
        ink: { DEFAULT: "var(--ink)", 2: "var(--ink-2)", 3: "var(--ink-3)" },
        line: { DEFAULT: "var(--line)", strong: "var(--line-strong)" },
        accent: { DEFAULT: "var(--accent)", soft: "var(--accent-soft)" },
        ok: { DEFAULT: "var(--ok)", soft: "var(--ok-soft)" },
        warn: { DEFAULT: "var(--warn)", soft: "var(--warn-soft)" },
        danger: { DEFAULT: "var(--danger)", soft: "var(--danger-soft)" },
        male: "var(--male)",
        female: "var(--female)",
      },
      borderRadius: {
        sm: "var(--r-sm)",
        md: "var(--r-md)",
        lg: "var(--r-lg)",
        sheet: "var(--r-sheet)",
      },
      boxShadow: {
        card: "var(--shadow-1)",
        float: "var(--shadow-2)",
        neu: "var(--neu-up)",
        "neu-in": "var(--neu-in)",
      },
      fontFamily: {
        sans: ["Paperlogy", "'Pretendard Variable'", "Pretendard", "-apple-system", "BlinkMacSystemFont", "system-ui", "'Apple SD Gothic Neo'", "'Malgun Gothic'", "sans-serif"],
      },
      transitionTimingFunction: {
        quiet: "cubic-bezier(.2,.7,.2,1)",
      },
    },
  },
  plugins: [],
}
