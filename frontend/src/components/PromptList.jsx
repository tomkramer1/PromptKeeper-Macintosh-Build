// src/components/PromptList.jsx
import { useEffect, useState } from "react";
import API from "../api/axios";

/* ---------------------------------------------------------------- helpers */
const deletePrompt = (id, token) =>
  API.delete(`/prompts/${id}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

/* ---------------------------------------------------------------- main */
export default function PromptList({ token, onUnauthorized }) {
  const [prompts, setPrompts]   = useState([]);
  const [onlyMine, setOnlyMine] = useState(false);

  /* ----------------------------- fetch list */
  async function fetchPrompts() {
    try {
      const { data } = await API.get("/prompts", {
        params:  { only_mine: onlyMine },
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      setPrompts(data);
    } catch (err) {
      if (err.response?.status === 401) {
        // 🔐 not logged in or token expired
        setOnlyMine(false);
        onUnauthorized?.();            // ⇦ tell App.jsx to redirect
        return;
      }
      console.error(err);
      alert("Could not load prompts");
    }
  }

  useEffect(() => {
    fetchPrompts();
  }, [onlyMine, token]);

  /* ----------------------------- delete one */
  async function handleDelete(id) {
    if (!window.confirm("Delete this prompt?")) return;
    try {
      await deletePrompt(id, token);
      setPrompts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      if (err.response?.status === 401) {
        onUnauthorized?.();
        return;
      }
      console.error(err);
      alert("Delete failed");
    }
  }

  /* ----------------------------- csv export */
  async function downloadCSV() {
    try {
      const res  = await API.get("/export", { responseType: "blob" });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href = url;
      a.download = "prompts.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert("Export failed");
    }
  }

  /* ----------------------------- UI */
  return (
    <section
      className="mb-6 rounded-lg border p-6 shadow-sm
                 border-gray-200 bg-white text-gray-900
                 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
    >
      <header className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Your Prompts</h2>

        <div className="flex items-center gap-4">
          {token && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(e) => setOnlyMine(e.target.checked)}
                className="accent-indigo-600"
              />
              Show only mine
            </label>
          )}

          <button
            onClick={downloadCSV}
            className="rounded bg-indigo-600 px-3 py-1 text-sm font-medium text-white
                       hover:bg-indigo-700 active:bg-indigo-800"
          >
            Export&nbsp;CSV
          </button>
        </div>
      </header>

      {prompts.length === 0 ? (
        <p className="italic text-gray-500">No prompts yet.</p>
      ) : (
        <ul className="space-y-4">
          {prompts.map((p) => (
            <li
              key={p.id}
              className="rounded border p-4 border-gray-200 dark:border-gray-700"
            >
              <div className="flex items-start justify-between">
                <div>
                  <strong>{p.title}</strong>
                  <span className="ml-1 text-xs text-gray-500">v{p.version}</span>
                </div>

                <button
                  onClick={() => handleDelete(p.id)}
                  title="Delete"
                  className="text-red-500 hover:text-red-600"
                >
                  🗑
                </button>
              </div>

              <div
                className="prose prose-sm mt-2 max-w-none break-words whitespace-pre-wrap
                           dark:prose-invert"
                dangerouslySetInnerHTML={{ __html: p.content }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
