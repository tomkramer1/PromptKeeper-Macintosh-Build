// src/components/ThemeToggle.jsx
import { useTheme } from '../context/ThemeContext';
import { useEffect } from 'react';

export default function ThemeToggle() {
  const { darkMode, toggleTheme } = useTheme();

  // 🧠 Sync the class on <html> when darkMode changes
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  return (
    <button
      onClick={toggleTheme}
      className="border px-3 py-1 rounded text-sm bg-gray-200 dark:bg-gray-700 dark:text-white transition-colors duration-300"
    >
      {darkMode ? '🌞 Light Mode' : '🌚 Dark Mode'}
    </button>
  );
}
