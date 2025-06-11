import { useTheme } from '../Context/ThemeContext';

export default function ThemeToggle() {
  const { dark, toggle } = useTheme();

  return (
    <button
      onClick={toggle}
      className="border px-3 py-1 rounded text-sm transition-colors
                 bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-white">
      {dark ? '☀️ Light Mode' : '🌙 Dark Mode'}
    </button>
  );
}
