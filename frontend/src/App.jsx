import { useState } from 'react';
import LoginForm   from './components/LoginForm';
import PromptForm  from './components/PromptForm';
import PromptList  from './components/PromptList';
import ThemeToggle from './components/ThemeToggle';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');

  const handleLogin = (newToken) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
  };

    return (
  <div className="min-h-screen p-8 transition-colors duration-300 ease-in-out bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    {/* …rest of the app… */}

      <div className="max-w-4xl mx-auto p-6">
        <header className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">🧠 PromptKeeper</h1>
          <ThemeToggle />
        </header>

        {!token ? (
          <LoginForm onLogin={handleLogin} />
        ) : (
          <>
            <PromptForm />
            <PromptList />
          </>
        )}
      </div>
    </div>
  );
}
