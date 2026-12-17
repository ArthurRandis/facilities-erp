/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",

  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],

  theme: {
    extend: {
      fontFamily: { sans: ['"Segoe UI Variable"', '"Segoe UI"', 'Inter', 'sans-serif'] },
      // Vermelho da marca e neutros sem o fundo azulado da paleta anterior.
      colors: {
        brand: { 50: '#fff1f2', 100: '#ffe1e3', 200: '#fecdd0', 300: '#f9a3aa', 400: '#ec6973', 500: '#c7222a', 600: '#a70e13', 700: '#900c11', 800: '#760f14', 900: '#641117', 950: '#390509' },
        slate: { 50: '#fafafa', 100: '#f5f5f5', 200: '#e5e5e5', 300: '#d1d1d1', 400: '#a3a3a3', 500: '#737373', 600: '#5b5b5b', 700: '#484848', 800: '#383838', 900: '#242424', 950: '#141414' },
      },
      boxShadow: { panel: '0 2px 6px -2px rgb(0 0 0 / 0.04), 0 12px 28px -18px rgb(0 0 0 / 0.09)', soft: '0 12px 36px -14px rgb(167 14 19 / 0.22)' },
    },
  },

  plugins: [],
};
