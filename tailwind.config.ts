import type { Config } from "tailwindcss";

// Smash Orbit brand: deep navy, gold orbit, white italic type.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#020817", // page background (poster's deep navy)
          900: "#07122B", // panels
          850: "#0C1A3A", // raised surfaces
          800: "#12234A",
          700: "#1C3160", // borders
          600: "#2A447E", // strong borders, inactive controls
        },
        royal: "#1B3A8F", // blue glow behind the page, like the poster's light streaks
        chalk: "#F7F8FF", // primary text
        mist: "#A7B3D1", // secondary text
        gold: {
          DEFAULT: "#EAB43C", // accent, the gold of "ORBIT" in the logo
          dim: "#D19E2C",
        },
        taken: "#FF8E72", // booked slots and items needing attention
      },
      fontFamily: {
        display: ["var(--font-display)", "Arial", "sans-serif"],
        sans: ["var(--font-body)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
