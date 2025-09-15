import { useEffect, useState, createContext, useContext } from 'react';

// Create theme context
const ThemeContext = createContext();

export function getActualTheme(theme) {
  if (theme === 'auto') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

// Theme provider component
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('promptkeeper-theme') || 'auto';
  });

  useEffect(() => {
    const actualTheme = getActualTheme(theme);
    document.documentElement.setAttribute('data-theme', actualTheme);
    localStorage.setItem('promptkeeper-theme', theme);
    
    // Listen for system theme changes when in auto mode
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (theme === 'auto') {
        const newActualTheme = getActualTheme(theme);
        document.documentElement.setAttribute('data-theme', newActualTheme);
      }
    };
    
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

// Custom hook to use theme
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return [context.theme, context.setTheme];
}

// Theme toggle component
export default function ThemeToggle() {
  const [theme, setTheme] = useTheme();

  const toggle = () => {
    const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'auto' : 'light';
    setTheme(nextTheme);
  };

  const getIcon = () => {
    if (theme === 'auto') return '🌗';
    if (theme === 'light') return '🌙';
    return '☀️';
  };

  const getTitle = () => {
    if (theme === 'auto') return 'Switch to light mode';
    if (theme === 'light') return 'Switch to dark mode';
    return 'Switch to auto mode';
  };

  return (
    <button
      onClick={toggle}
      className="theme-toggle"
      title={getTitle()}
    >
      {getIcon()}
    </button>
  );
}
