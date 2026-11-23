/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        nebula: {
          teal: {
            DEFAULT: '#335A64',
            light: '#477a87',
            dark: '#213a40',
          },
          sage: {
            DEFAULT: '#BDD1CF',
            light: '#d6e4e3',
            dark: '#9bb8b5',
          },
          slate: {
            DEFAULT: '#686779',
            light: '#838296',
            dark: '#4c4b58',
          },
          plum: {
            DEFAULT: '#3F1932',
            light: '#61274e',
            dark: '#270e1f',
          },
          terracotta: {
            DEFAULT: '#A63826',
            light: '#c84732',
            dark: '#7e2a1c',
          },
          warmgrey: '#C9C1BE',
          coolgrey: '#9CA4A6',
          blush: '#C7A699',
          wine: '#592D58',
          crimson: '#7A232E',
          surface: {
            950: '#070c0e',
            900: '#0c1518',
            800: '#132126',
            700: '#1b2f36',
            600: '#254049',
          },
          border: 'rgba(189, 209, 207, 0.15)',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 12s linear infinite',
      },
    },
  },
  plugins: [],
};
