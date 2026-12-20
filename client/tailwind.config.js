/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff6ff', 100: '#dbeafe', 500: '#3b82f6', 600: '#25b0eb8f',
          700: '#1dd2d8', 800: '#1eaf9e', 900: '#1e6a8a',
        },
        ink: { 800: '#1f2937', 900: '#111827' },
      },
    },
  },
  plugins: [],
};
