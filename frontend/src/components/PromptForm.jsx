// src/components/PromptForm.jsx
import { useState }   from "react";
import API            from "../api/axios";
import ReactQuill     from "react-quill";
import "react-quill/dist/quill.snow.css";

export default function PromptForm() {
  const [title,   setTitle]   = useState("");
  const [content, setContent] = useState("");

  async function submitPrompt() {
    try {
      await API.post("/prompts/", { user: "anonymous", title, content });
      alert("Prompt submitted!");
      setTitle("");
      setContent("");
    } catch (err) {
      console.error(err);
      alert("Error submitting prompt");
    }
  }

  return (
    <section
      className="
        mb-6 rounded-lg border p-6 shadow-sm
        border-gray-200 bg-white  text-gray-900
        dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100
      "
    >
      <h2 className="mb-4 text-lg font-semibold">Submit New Prompt</h2>

      {/* ── title field ───────────────────────────────────────── */}
      <input
        type="text"
        placeholder="Prompt Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="
          mb-3 w-full rounded border p-2
          border-gray-300 bg-gray-100  text-gray-900 placeholder-gray-600
          focus:border-indigo-500 focus:outline-none
          dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-400
        "
      />

      {/* ── rich-text editor ─────────────────────────────────── */}
      <ReactQuill
        theme="snow"
        value={content}
        onChange={setContent}
        placeholder="Write your rich prompt here…"
        className="
          mb-4 bg-gray-100 text-gray-900
          dark:bg-gray-800 dark:text-gray-100

          /* Quill inner elements */
          [&>.ql-container]:rounded-b
          [&>.ql-container]:bg-transparent
          dark:[&>.ql-container]:bg-transparent

          [&>.ql-toolbar]:rounded-t [&>.ql-toolbar]:bg-gray-50
          dark:[&>.ql-toolbar]:bg-gray-700
        "
      />

      {/* ── submit button ─────────────────────────────────────── */}
      <button
        onClick={submitPrompt}
        className="
          rounded bg-emerald-600 px-5 py-2 font-medium text-white
          hover:bg-emerald-700 active:bg-emerald-800
          dark:bg-emerald-500 dark:hover:bg-emerald-600
        "
      >
        Submit
      </button>
    </section>
  );
}
