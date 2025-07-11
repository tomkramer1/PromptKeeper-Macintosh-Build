// unchanged except we tell the user the columns we expect
import { useRef, useState } from "react";
import API from "../api/axios";

export default function ImportButton({ onDone }) {
  const inputRef = useRef();
  const [busy, setBusy] = useState(false);

  async function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      await API.post("/prompts/import", form);
      onDone?.();
      alert("Imported successfully ✅");
    } catch {
      alert("Import failed – make sure your CSV has at least 'title' & 'content' columns.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  return (
    <>
      <input type="file" accept=".csv" hidden ref={inputRef} onChange={handleFile} />
      <button
        className="rounded bg-indigo-600 px-3 py-1 text-sm font-medium text-white
                   hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60"
        disabled={busy}
        onClick={() => inputRef.current.click()}
      >
        {busy ? "Import…" : "Import CSV"}
      </button>
    </>
  );
}
