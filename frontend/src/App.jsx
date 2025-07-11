// src/App.jsx
import { useState }   from "react";
import { Brain }      from "lucide-react";
import LoginForm      from "./components/LoginForm";

import PromptList     from "./components/PromptList";
import ThemeToggle    from "./components/ThemeToggle";
import AuthButton     from "./components/AuthButton";

/* ——— reusable card wrapper ——— */
const Card = ({ children }) => (
  <section className="mt-8 rounded-xl border border-gray-200 bg-white p-6 shadow-sm
                      dark:border-gray-700 dark:bg-gray-800">
    {children}
  </section>
);

/* ——— main app ——— */
export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") || "");

  /* lift token up/down */
  const handleLogin  = (newToken) => {
    localStorage.setItem("token", newToken);
    setToken(newToken);
  };
  const handleLogout = () => {
    localStorage.removeItem("token");
    setToken("");
  };

  /* ——— layout shell ——— */
  return (
    <div className="flex flex-col items-center min-h-screen
                    bg-gray-50 text-gray-900
                    dark:bg-gray-900 dark:text-gray-100">

      {/* ── sticky top-bar ───────────────────────────── */}
      <header className="sticky top-0 z-10 w-full
                         flex items-center justify-between
                         px-6 py-4 shadow-sm backdrop-blur
                         bg-white/80 dark:bg-gray-800/80">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Brain className="size-6 text-pink-500" />
          PromptKeeper
        </h1>

        <div className="flex items-center gap-4">
          <ThemeToggle />
          <AuthButton
            token={token}
            onLogin={handleLogin}
            onLogout={handleLogout}
          />
        </div>
      </header>

      {/* ── page content (centred column) ────────────── */}
      <div className="flex justify-center w-full">
       {/* ── page content ─────────────────── */}
<main
  className="
    mx-auto            /* centre horizontally */
    max-w-4xl          /* hard cap */
    w-full sm:w-auto   /* 100 % on mobile, auto above 640 px */
    p-6
  "
>
  {!token ? (
    <Card>
      <LoginForm onLogin={handleLogin} />
    </Card>
  ) : (
    <>
      <Card>
       <PromptList token={token} onUnauthorized={handleLogout} />
        </Card>
    </>
  )}
</main>

      </div>
    </div>
  );
}
