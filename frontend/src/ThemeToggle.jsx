import { useEffect, useState } from 'react';

export default function ThemeToggle() {
  // "light" | "dark"
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('promptkeeper-theme') || 'light';
  });

  // push the chosen theme to <html data-theme="">
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('promptkeeper-theme', theme);
  }, [theme]);

  const toggle = () => setTheme(prev => (prev === 'light' ? 'dark' : 'light'));

  return (
    <button
      onClick={toggle}
      className="theme-toggle"
      title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
    >
      {theme === 'light' ? '🌙' : '☀️'}
    </button>
  );
}
