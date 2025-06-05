import { useState, useEffect } from 'react';
import LoginForm from './components/LoginForm';
import PromptForm from './components/PromptForm';
import PromptList from './components/PromptList';
import ThemeToggle from './components/ThemeToggle'; // ✅ using the correct file
import { useTheme } from './context/ThemeContext'; // ✅ make sure the path is correct

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const { darkMode } = useTheme(); // 💡 pull from context

  const handleLogin = (newToken) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
  };

  return (
    <div
      className={`min-h-screen p-8 transition-colors duration-300 ease-in-out ${
        darkMode ? 'bg-gray-900 text-white' : 'bg-white text-black'
      }`}
    >
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">🧠 PromptKeeper</h1>
          <ThemeToggle />
        </div>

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

export default App;
