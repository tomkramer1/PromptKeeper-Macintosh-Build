import { useState, useEffect } from 'react';
import LoginForm from './components/LoginForm';
import PromptForm from './components/PromptForm';
import PromptList from './components/PromptList';
import DarkModeToggle from './components/DarkModeToggle'; // make sure this exists

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');

  const handleLogin = (newToken) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
  };

return (
 <div className="min-h-screen p-8 bg-white text-black dark:bg-gray-900 dark:text-white transition-colors duration-300 ease-in-out">
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">🧠 PromptKeeper</h1>
        <DarkModeToggle />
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
