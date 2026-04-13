import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // ── Core palette ─────────────────────────────────────────────
        background: "#000000",
        foreground: "#FFFFFF",

        // ── Accent — GrowUni amber ────────────────────────────────────
        accent: {
          DEFAULT: "#FFB300",
          hover: "#FFC933",
          muted: "#FFB30020",
          foreground: "#000000",
        },

        // ── Muted text ───────────────────────────────────────────────
        muted: {
          DEFAULT: "#666666",
          foreground: "#999999",
        },

        // ── Surface layers ───────────────────────────────────────────
        surface: {
          DEFAULT: "#1A1A1A",
          elevated: "#222222",
          hover: "#252525",
          border: "#2A2A2A",
        },

        // ── Status ───────────────────────────────────────────────────
        success: {
          DEFAULT: "#22C55E",
          muted: "#22C55E20",
        },
        warning: {
          DEFAULT: "#F59E0B",
          muted: "#F59E0B20",
        },
        error: {
          DEFAULT: "#EF4444",
          muted: "#EF444420",
        },
        info: {
          DEFAULT: "#3B82F6",
          muted: "#3B82F620",
        },
      },

      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Menlo", "monospace"],
      },

      borderRadius: {
        DEFAULT: "0.5rem",
        lg: "0.75rem",
        xl: "1rem",
      },

      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        pulse: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.4" },
        },
      },

      animation: {
        "fade-in": "fade-in 0.2s ease-out",
        pulse: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
    },
  },
  plugins: [],
};

export default config;
