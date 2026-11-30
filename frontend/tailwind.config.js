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
            dark: '#335A64',
          },
          sage: {
            DEFAULT: '#BDD1CF',
            dark: '#9CA4A6',
          },
          slate: {
            DEFAULT: '#686779',
            dark: '#686779',
          },
          plum: {
            DEFAULT: '#3F1932',
            light: '#592D58',
            dark: '#3F1932',
          },
          terracotta: {
            DEFAULT: '#A63826',
            dark: '#7A232E',
          },
          warmgrey: '#C9C1BE',
          coolgrey: '#9CA4A6',
          blush: '#C7A699',
          wine: '#592D58',
          crimson: '#7A232E',
          // Dark surfaces derived from the palette (plum #3f1932 towards black) so every screen shares one stage
          surface: {
            950: '#0e0b0d',
            900: '#171215',
            850: '#1c1519',
            800: '#211a1e',
            700: '#2c2328',
            600: '#3a2f35',
          },
          ink: '#f3efed',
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
