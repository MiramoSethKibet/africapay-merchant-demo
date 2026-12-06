/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          800: '#164e87',
          900: '#0f3d6e',
          950: '#0b1f3b',
        },
        mpesa: {
          500: '#00a859',
          600: '#008f4c',
        },
      },
    },
  },
  plugins: [],
};
