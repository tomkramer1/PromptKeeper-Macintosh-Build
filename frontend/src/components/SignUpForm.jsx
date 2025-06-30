// src/components/SignUpForm.jsx
import { useState }   from "react";
import { Eye, EyeOff } from "lucide-react";   // 👁️ icons
import API            from "../api/axios";

export default function SignUpForm({ onSignUp }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPw,  setShowPw]    = useState(false);
  const [busy,    setBusy]      = useState(false);

  /* --------------------------- handlers --------------------------- */
  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);

    try {
      /* ①  create the account */
      await API.post("/signup", { username, password });

      /* ②  immediately log-in */
      const { data } = await API.post(
        "/login",
        new URLSearchParams({ username, password }),
        { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
      );

      onSignUp?.(data.access_token);      // 🔑 lift token up
    } catch (err) {
      console.error(err);
      alert(
        err.response?.data?.detail ??
        "Sign-up failed. Username may already be taken."
      );
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- UI ------------------------------ */
  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Create account</h2>

      {/* ── username ───────────────────────────────────────────── */}
      <input
        required
        placeholder="Username"
        className="h-10 rounded border px-3 dark:bg-gray-800"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />

      {/* ── password with eye toggle ───────────────────────────── */}
      <div className="relative">
        <input
          required
          type={showPw ? "text" : "password"}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-10 w-full rounded border px-3 pr-10 dark:bg-gray-800"
        />

        <button
          type="button"
          onClick={() => setShowPw((v) => !v)}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-500
                     hover:text-gray-700 dark:hover:text-gray-300"
        >
          {showPw ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* ── submit ─────────────────────────────────────────────── */}
      <button
        disabled={busy}
        className="rounded bg-emerald-600 py-2 font-medium text-white
                   hover:bg-emerald-700 disabled:opacity-60"
      >
        {busy ? "Creating…" : "Sign Up"}
      </button>
    </form>
  );
}
