import { useState } from 'react';
import LoginForm from './components/LoginForm';
import PromptForm from './components/PromptForm';
import PromptList from './components/PromptList';

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');

  const handleLogin = (newToken) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
  };

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      {!token ? (
        <LoginForm onLogin={handleLogin} />
      ) : (
        <>
          <PromptForm />
          <PromptList />
        </>
      )}
    </div>
  );
}

export default App;
