/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  safelist: [                    // 👈  add this array
    'dark:bg-gray-900',
    'dark:text-gray-100',
  ],
  theme: { extend: {} },
  plugins: [],
};
