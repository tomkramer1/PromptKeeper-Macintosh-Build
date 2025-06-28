// src/components/PromptList.jsx
import { useEffect, useState } from "react";
import API from "../api/axios";

/* ───────────────────────── helpers ────────────────────────── */
const deletePrompt = (id) => API.delete(`/prompts/${id}`);

/* ───────────────────────── component ──────────────────────── */
export default function PromptList() {
  /* ------------ local state -------------------------------- */
  const [prompts, setPrompts] = useState([]);
  const [query,   setQuery]   = useState("");   // 🔍 search text

  /* ------------ fetch list --------------------------------- */
  async function fetchPrompts() {
    try {
      const searching = query.trim().length >= 2;            // min 2 chars
      const endpoint  = searching ? "/prompts/search" : "/prompts";
      const { data }  = await API.get(endpoint, {
        params: searching ? { text: query } : undefined
      });
      setPrompts(data);
    } catch (err) {
      console.error(err);
      alert("Could not load prompts");
    }
  }

  /* initial load + debounce on `query` change */
  useEffect(() => {
    const id = setTimeout(fetchPrompts, 300);  // 300 ms debounce
    return () => clearTimeout(id);
  }, [query]);

  /* ------------ delete one -------------------------------- */
  async function handleDelete(id) {
    if (!window.confirm("Delete this prompt?")) return;
    try {
      await deletePrompt(id);
      setPrompts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      console.error(err);
      alert("Delete failed");
    }
  }

  /* ------------ CSV export -------------------------------- */
  async function downloadCSV() {
    try {
      const res  = await API.get("/prompts/export", { responseType: "blob" });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url  = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), {
        href: url,
        download: "prompts.csv",
      }).click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert("Export failed");
    }
  }

  /* ───────────────────────── UI ───────────────────────────── */
  return (
    <section
      className="mb-6 rounded-lg border p-6 shadow-sm
                 border-gray-200 bg-white text-gray-900
                 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Your Prompts</h2>

        {/* right–hand controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* 🔍 search box */}
          <input
            type="search"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="
              h-8 shrink rounded border border-gray-300 px-2 text-sm
              focus:border-indigo-500 focus:outline-none
              dark:border-gray-600 dark:bg-gray-900/60 dark:text-gray-100
            "
          />

          {/* CSV button */}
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
        <p className="italic text-gray-500">No prompts found.</p>
      ) : (
        <ul className="space-y-4">
          {prompts.map((p) => (
            <li
              key={p.id}
              className="rounded border p-4
                         border-gray-200 dark:border-gray-700"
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
                className="
                  prose prose-sm mt-2
                  whitespace-pre-wrap break-all
                  dark:prose-invert
                "
                dangerouslySetInnerHTML={{ __html: p.content }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* -------------- multi-user extras (commented) -----------------

const [onlyMine, setOnlyMine] = useState(false);

…inside fetchPrompts():
params: searching
  ? { text: query, only_mine: onlyMine }
  : { only_mine: onlyMine },

…checkbox in <header>:
<label className="flex items-center gap-2 text-sm">
  <input
    type="checkbox"
    checked={onlyMine}
    onChange={(e) => setOnlyMine(e.target.checked)}
    className="accent-indigo-600"
  />
  Show only mine
</label>

---------------------------------------------------------------- */
