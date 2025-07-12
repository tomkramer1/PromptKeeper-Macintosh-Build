// src/components/PromptForm.jsx
import { useEffect, useState } from "react";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import API from "../api/axios";

/**
 * PromptForm
 * ──────────
 * • create-mode → initial === null  → POST /prompts
 * • edit-mode   → initial is a Prompt → PUT  /prompts/:id
 *
 * Props
 * ─────
 * initial ?: { id:number, title:string, content:string, tags?:string[] }
 * onDone()  – called after successful save
 * onCancel? – optional; if supplied a “Cancel” button is shown in edit-mode
 */
export default function PromptForm({ initial = null, onDone, onCancel }) {
  /* ── local state ─────────────────────────────────────────── */
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body,  setBody]  = useState(initial?.content ?? "");
  const [tags,  setTags]  = useState(
    Array.isArray(initial?.tags) ? initial.tags.join(", ") : initial?.tags ?? ""
  );
  const [busy,  setBusy]  = useState(false);

  /* keep form in sync when parent swaps the edit target */
  useEffect(() => {
    setTitle(initial?.title   ?? "");
    setBody( initial?.content ?? "");
    setTags(
      Array.isArray(initial?.tags) ? initial.tags.join(", ") : initial?.tags ?? ""
    );
  }, [initial]);

  const reset = () => { setTitle(""); setBody(""); setTags(""); };

  /** returns `true` when the (trimmed) tag list ≤ 5 */
  const tagsOk = () => {
    if (!tags.trim()) return true;
    return (
      tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean).length <= 5
    );
  };

  /* ── submit (create OR update) ───────────────────────────── */
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!tagsOk()) {
      alert("Maximum five tags, comma-separated.");
      return;
    }

    setBusy(true);

    const tagsArr = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)            // remove empties
      .slice(0, 5);               // hard-cap

    const payload = {
      title,
      content: body,
      tags: tagsArr.length ? tagsArr : undefined, // don’t send [] if blank
    };

    try {
      if (initial) {
        await API.put(`/prompts/${initial.id}`, payload);   // server bumps version
      } else {
        await API.post("/prompts", payload);
      }
      onDone?.();   // parent refreshes list
      reset();
    } catch (err) {
      console.error(err);
      alert("Error saving prompt");
    } finally {
      setBusy(false);
    }
  };

  /* ── UI ──────────────────────────────────────────────────── */
  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow
                 dark:border-gray-700 dark:bg-[#1e1e2f]"
    >
      <h2 className="text-lg font-semibold">
        {initial ? "Edit Prompt" : "New Prompt"}
      </h2>

      {/* Title ------------------------------------------------ */}
      <input
        type="text"
        placeholder="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
        className="w-full rounded border border-gray-300 p-2
                   focus:border-indigo-500 focus:outline-none
                   dark:border-gray-600 dark:bg-[#29293e] dark:text-gray-100"
      />

      {/* Tags ------------------------------------------------- */}
      <input
        type="text"
        placeholder="Tags (max 5, comma-separated)"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        className={`w-full rounded border p-2
          ${tagsOk() ? "border-gray-300 dark:border-gray-600"
                      : "border-red-500 dark:border-red-500"}
          focus:border-indigo-500 focus:outline-none
          dark:bg-[#29293e] dark:text-gray-100`}
      />

      {/* Body ------------------------------------------------- */}
      <ReactQuill
        theme="snow"
        value={body}
        onChange={setBody}
        className="bg-white dark:bg-white/90"
        modules={{
          toolbar: [
            ["bold", "italic", "underline"],
            [{ list: "ordered" }, { list: "bullet" }],
            ["link", "clean"],
          ],
        }}
      />

      {/* Actions --------------------------------------------- */}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-teal-600 px-4 py-2 font-medium text-white
                     hover:bg-teal-700 active:bg-teal-800 disabled:opacity-60"
        >
          {busy ? "Saving…" : initial ? "Save Changes" : "Create"}
        </button>

        {initial && onCancel && (
          <button
            type="button"
            onClick={() => { reset(); onCancel(); }}
            className="rounded border border-gray-400 px-3 py-2 text-sm
                       hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
