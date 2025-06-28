// src/components/AuthButton.jsx
import { useState } from "react";
import LoginForm     from "./LoginForm";

export default function AuthButton({ token, onLogin, onLogout }) {
  const [showForm, setShowForm] = useState(false);

  /* ---------- logged-in ---------- */
  if (token) {
    return (
      <button
        onClick={onLogout}
        className="rounded bg-red-600 px-3 py-1 text-sm font-medium text-white
                   hover:bg-red-700 active:bg-red-800"
      >
        Log&nbsp;out
      </button>
    );
  }

  /* ---------- logged-out ---------- */
  return (
    <>
      <button
        onClick={() => setShowForm((v) => !v)}
        className="rounded bg-indigo-600 px-3 py-1 text-sm font-medium text-white
                   hover:bg-indigo-700 active:bg-indigo-800"
      >
        Log&nbsp;in
      </button>

      {showForm && (
        <div className="absolute right-6 top-16 z-20 w-80 rounded-lg border
                        border-gray-200 bg-white p-4 shadow-lg
                        dark:border-gray-700 dark:bg-gray-800">
          <LoginForm
            onLogin={(tok) => {
              onLogin(tok);
              setShowForm(false);
            }}
          />
        </div>
      )}
    </>
  );
}
