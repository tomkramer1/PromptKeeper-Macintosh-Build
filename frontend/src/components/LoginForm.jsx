// src/components/LoginForm.jsx
import { useState } from "react";
import API              from "../api/axios";
import { Eye, EyeOff }  from "lucide-react";

export default function LoginForm({ onLogin }) {
  /* ------------------------------------------------ state */
  const [mode, setMode]                 = useState("login");  // "login" | "signup"
  const [username, setUsername]         = useState("");
  const [password, setPassword]         = useState("");
  const [showPw,  setShowPw]            = useState(false);    // eye-toggle
  const isLogin = mode === "login";

  /* ------------------------------------------------ submit */
  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (isLogin) {
        /* ---------- LOGIN ---------- */
        const body  = new URLSearchParams({ username, password });
        const { data } = await API.post("/login", body);      // token + type
        onLogin?.(data.access_token);
      } else {
        /* ---------- SIGN-UP ---------- */
        await API.post("/signup", { username, password });
        /* auto-login after sign-up */
        const body  = new URLSearchParams({ username, password });
        const { data } = await API.post("/login", body);
        onLogin?.(data.access_token);
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || "Request failed");
    }
  }

  /* ------------------------------------------------ UI */
  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <h2 className="text-xl font-semibold text-center">
        {isLogin ? "Log in" : "Create account"}
      </h2>

      {/* username */}
      <input
        type="text"
        required
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder="Username"
        className="w-full rounded border border-gray-300 p-2
                   focus:border-indigo-500 focus:outline-none
                   dark:border-gray-600 dark:bg-gray-900/60"
      />

      {/* password + eye */}
      <div className="relative">
        <input
          type={showPw ? "text" : "password"}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full rounded border border-gray-300 p-2 pr-10
                     focus:border-indigo-500 focus:outline-none
                     dark:border-gray-600 dark:bg-gray-900/60"
        />
        <button
          type="button"
          aria-label={showPw ? "Hide password" : "Show password"}
          onClick={() => setShowPw((v) => !v)}
          className="absolute inset-y-0 right-0 flex items-center px-2 text-gray-500
                     hover:text-gray-700 dark:hover:text-gray-300"
        >
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>

      {/* submit */}
      <button
        type="submit"
        className="w-full rounded bg-indigo-600 py-2 font-medium text-white
                   hover:bg-indigo-700 active:bg-indigo-800"
      >
        {isLogin ? "Log in" : "Sign up"}
      </button>

      {/* toggle link */}
      <p className="text-center text-sm">
        {isLogin ? (
          <>
            Don’t have an account?{" "}
            <button
              type="button"
              onClick={() => setMode("signup")}
              className="font-medium text-indigo-600 hover:underline"
            >
              Sign up
            </button>
          </>
        ) : (
          <>
            Already registered?{" "}
            <button
              type="button"
              onClick={() => setMode("login")}
              className="font-medium text-indigo-600 hover:underline"
            >
              Log in
            </button>
          </>
        )}
      </p>
    </form>
  );
}
