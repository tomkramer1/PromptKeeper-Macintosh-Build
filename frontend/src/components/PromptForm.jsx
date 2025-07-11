// src/components/PromptForm.jsx
import { useEffect, useState } from "react";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import API from "../api/axios";

/**
 * PromptForm
 * ──────────
 * • create-mode  ⇢ initial === null  ⇢ POST /prompts
 * • edit-mode    ⇢ initial is a Prompt object  ⇢ PUT  /prompts/:id
 *
 * Props
 * ─────
 * initial ?: { id:number, title:string, content:string, … }
 * onDone()  – called after successful save (parent usually refreshes list)
 * onCancel? – optional; if supplied a “Cancel” button is shown in edit-mode
 */
export default function PromptForm({ initial = null, onDone, onCancel }) {
  /* ── local state ────────────────────────────────────────── */
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body,  setBody]  = useState(initial?.content ?? "");
  const [busy,  setBusy]  = useState(false);

  /* keep form in sync when user picks another prompt to edit */
  useEffect(() => {
    setTitle(initial?.title   ?? "");
    setBody( initial?.content ?? "");
  }, [initial]);

  /* little helper */
  const reset = () => { setTitle(""); setBody(""); };

  /* ── submit (create OR update) ──────────────────────────── */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);

    try {
      if (initial) {
        /* edit → PUT (version bump handled server-side) */
        await API.put(`/prompts/${initial.id}`, { title, content: body });
      } else {
        /* create → POST */
        await API.post("/prompts", { title, content: body });
      }

      onDone?.();    // parent refreshes list / hides form
      reset();
    } catch (err) {
      console.error(err);
      alert("Error saving prompt");
    } finally {
      setBusy(false);
    }
  };

  /* ── UI ─────────────────────────────────────────────────── */
  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow
                 dark:border-gray-700 dark:bg-[#1e1e2f]"
    >
      <h2 className="text-lg font-semibold">
        {initial ? "Edit Prompt" : "New Prompt"}
      </h2>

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
