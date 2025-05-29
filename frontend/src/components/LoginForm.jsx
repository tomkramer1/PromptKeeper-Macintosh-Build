import { useState } from 'react';
import API from '../api/axios';

function LoginForm({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

const login = async () => {
  try {
    const form = new URLSearchParams();
    form.append('username', username);
    form.append('password', password);
    const res = await API.post('/login', form);
    console.log("✅ Login successful:", res.data);
    onLogin(res.data.access_token);
  } catch (err) {
    console.error("❌ Login failed:", err.response?.data || err.message);
    alert(`Login failed: ${err.response?.data?.detail || "Unknown error"}`);
  }
};


  return (
    <div className="max-w-sm mx-auto bg-white p-4 shadow rounded">
      <h2 className="text-xl font-bold mb-4">Login</h2>
      <input className="border w-full p-2 mb-2" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <input type="password" className="border w-full p-2 mb-4" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="bg-blue-600 text-white px-4 py-2 rounded w-full" onClick={login}>Login</button>
    </div>
  );
}

export default LoginForm;
