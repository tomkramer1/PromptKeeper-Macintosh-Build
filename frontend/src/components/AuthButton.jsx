// src/components/AuthButton.jsx
import { useState } from "react";
import LoginForm   from "./LoginForm";
import SignUpForm  from "./SignUpForm";

export default function AuthButton({ token, onLogin, onLogout }) {
  const [showModal, setShowModal] = useState(false);
  const [mode,      setMode]      = useState("login"); // "login" | "signup"

  return (
    <>
      {token ? (
        <button
          onClick={onLogout}
          className="rounded bg-gray-200 px-3 py-1 text-sm font-medium
                     hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600"
        >
          Log&nbsp;out
        </button>
      ) : (
        <button
          onClick={() => { setMode("login"); setShowModal(true); }}
          className="rounded bg-indigo-600 px-3 py-1 font-medium text-white
                     hover:bg-indigo-700 active:bg-indigo-800"
        >
          Log&nbsp;In
        </button>
      )}

      {/* ── modal ───────────────────────────────────────────── */}
      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          className="fixed inset-0 z-40 flex items-center justify-center
                     bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-lg bg-white p-6
                       dark:bg-gray-800 dark:text-gray-100"
          >
            {mode === "login" ? (
              <>
                <LoginForm
                  onLogin={(tok) => { onLogin(tok); setShowModal(false); }}
                />
                <p className="mt-4 text-center text-sm">
                  No account?{" "}
                  <button
                    type="button"
                    className="text-indigo-600 hover:underline"
                    onClick={() => setMode("signup")}
                  >
                    Sign&nbsp;up
                  </button>
                </p>
              </>
            ) : (
              <>
                <SignUpForm
                  onSignUp={(tok) => { onLogin(tok); setShowModal(false); }}
                />
                <p className="mt-4 text-center text-sm">
                  Already have an account?{" "}
                  <button
                    type="button"
                    className="text-indigo-600 hover:underline"
                    onClick={() => setMode("login")}
                  >
                    Log&nbsp;in
                  </button>
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
