/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      },
      colors: {
        navy: {
          950: "#081121",
          900: "#0F1E3A",
          800: "#162A4D",
          700: "#1F3B6B",
          600: "#284E8A"
        },
        trust: {
          blue: "#1E4E8C",
          muted: "#476996",
          canvas: "#F7F9FC",
          border: "#E2E8F0"
        }
      }
    }
  },
  plugins: []
};
