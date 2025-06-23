// src/App.jsx
import { useState } from "react";
import { Brain }     from "lucide-react";
import LoginForm     from "./components/LoginForm";
import PromptForm    from "./components/PromptForm";
import PromptList    from "./components/PromptList";
import ThemeToggle   from "./components/ThemeToggle";

/* ——— reusable card wrapper ——— */
const Card = ({ children }) => (
  <section
    className="
      mt-8 rounded-xl border border-gray-200 bg-white shadow-sm
      dark:border-gray-700 dark:bg-gray-800
      p-6
    "
  >
    {children}
  </section>
);

/* ——— main app ——— */
export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");

  /* login comes from <LoginForm> */
  const handleLogin = (newToken) => {
    localStorage.setItem("token", newToken);
    setToken(newToken);
  };

  /* ➜ NEW: let children kick us back to login on 401 */
  const handleLogout = () => {
    localStorage.removeItem("token");
    setToken("");
  };

  return (
    <div
      className="
        min-h-screen bg-gray-50 text-gray-900
        dark:bg-gray-900 dark:text-gray-100
        flex flex-col
      "
    >
      {/* sticky top-bar */}
      <header
        className="
          sticky top-0 z-10 flex items-center justify-between
          px-6 py-4 shadow-sm backdrop-blur
          bg-white/80 dark:bg-gray-800/80
        "
      >
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Brain className="size-6 text-pink-500" />
          PromptKeeper
        </h1>

        <ThemeToggle />
      </header>

      {/* page content */}
      <main className="mx-auto w-full max-w-4xl p-6">
        {!token ? (
          <Card>
            <LoginForm onLogin={handleLogin} />
          </Card>
        ) : (
          <>
            <Card>
              <PromptForm />
            </Card>

            <Card>
              {/* ➜ prop changed: tell PromptList how to handle 401 */}
              <PromptList onUnauthorized={handleLogout} />
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
