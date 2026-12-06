/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          800: '#164e87',
          900: '#0f3d6e',
          950: '#081c38',
        },
      },
    },
  },
  plugins: [],
};
