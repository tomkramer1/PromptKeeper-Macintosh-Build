/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class', // 🚨 CRUCIAL
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
corePlugins: {
  preflight: true,
}
