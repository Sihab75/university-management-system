/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: { brand: { 700: '#14532d', 600: '#166534', 500: '#16a34a' } }
    }
  },
  plugins: []
};
