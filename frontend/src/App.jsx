/* ---------- imports ---------- */
import { useState, useEffect, useRef } from 'react';
import './App.css';
import ThemeToggle from './ThemeToggle';
import Papa from 'papaparse';          // CSV helper

/* ------------------------------------------------------------ */
/*                         React component                      */
/* ------------------------------------------------------------ */
function App() {
  /* ─── state ─── */
  const [prompts,   setPrompts]   = useState([]);
  const [newTitle,  setNewTitle]  = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newTags,   setNewTags]   = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [editingId, setEditingId]  = useState(null);    // ← null = create mode
  const [searchQuery, setSearchQuery] = useState('');

  const fileInputRef = useRef(null);

  /* ─── bootstrap ─── */
  useEffect(() => {
    const saved = localStorage.getItem('promptkeeper-prompts');
    if (saved) setPrompts(JSON.parse(saved));
  }, []);

  const savePrompts = (list) =>
    localStorage.setItem('promptkeeper-prompts', JSON.stringify(list));

  /* ========== helpers ========== */
  /** bump “vX” suffix (Report → Report v2, Report v2 → Report v3, …) */
  function bumpVersion(title) {
    const m = title.match(/^(.*?)(?:\s+v(\d+))?$/i);
    const base = (m?.[1] || title).trim();
    const next = (parseInt(m?.[2] ?? '1', 10) + 1).toString();
    return `${base} v${next}`;
  }

  /* ----------  EXPORT  ---------- */
  const handleExport = () => {
    const rows = prompts.map(({ title, content, tags }) => ({
      title,
      content,
      tags: (tags ?? []).join(', '),
    }));
    const csv  = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);

    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `prompts-${new Date().toISOString().slice(0, 10)}.csv`,
    });
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ----------  IMPORT  ---------- */
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        let imported;
        if (file.name.toLowerCase().endsWith('.csv')) {
          const { data } = Papa.parse(reader.result, {
            header: true,
            skipEmptyLines: true,
          });
          imported = data.map((row) => ({
            id:         Date.now() + Math.random(),
            title:      row.title   || 'Untitled Prompt',
            content:    row.content || '',
            tags:       (row.tags ?? '')
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }));
        } else {
          imported = JSON.parse(reader.result);
        }

        if (Array.isArray(imported)) {
          setPrompts(imported);
          savePrompts(imported);
        } else {
          alert('Invalid file format – expected CSV or JSON array.');
        }
      } catch {
        alert('Failed to parse the selected file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  /* ----------  ADD / SAVE  ---------- */
  const addPrompt = () => {
    if (!newPrompt.trim()) return;
    setIsLoading(true);

    let updated;

    if (editingId) {
      /* ---- SAVE edits ---- */
      updated = prompts.map((p) =>
        p.id === editingId
          ? {
              ...p,
              title: bumpVersion(newTitle.trim() || p.title),
              content: newPrompt.trim(),
              tags: newTags.split(',').map((t) => t.trim()).filter(Boolean),
              updated_at: new Date().toISOString(),
            }
          : p
      );
    } else {
      /* ---- CREATE new prompt ---- */
      const prompt = {
        id:         Date.now(),
        title:      newTitle.trim() || 'Untitled Prompt',
        content:    newPrompt.trim(),
        tags:       newTags.split(',').map((t) => t.trim()).filter(Boolean),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      updated = [prompt, ...prompts];
    }

    setPrompts(updated);
    savePrompts(updated);

    // reset form
    setNewTitle('');
    setNewPrompt('');
    setNewTags('');
    setEditingId(null);
    setIsLoading(false);
  };

  /* ----------  DELETE  ---------- */
  const deletePrompt = (id) => {
    const updated = prompts.filter((p) => p.id !== id);
    setPrompts(updated);
    savePrompts(updated);
  };

  /* ----------  COPY  ---------- */
  const copyToClipboard = async (text) => {
    try { await navigator.clipboard.writeText(text); } catch {}
  };

  /* ----------  FILTER  ---------- */
  const filteredPrompts = prompts.filter(({ title, content, tags }) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      title.toLowerCase().includes(q) ||
      content.toLowerCase().includes(q) ||
      (tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  });

  /* ------------------------------------------------------------ */
  /*                          render                              */
  /* ------------------------------------------------------------ */
  return (
    <div className="App">
      {/* ---------- Header ---------- */}
      <header className="app-header">
        <div className="header-content">
          <h1>🔖 PromptKeeper</h1>
          <p className="subtitle">Organize and manage your AI prompts</p>
        </div>
        <ThemeToggle />
      </header>

      {/* ---------- Main ---------- */}
      <main className="main-content">
        {/* --- New / Edit prompt form --- */}
        <div className="prompt-input-section">
          <h2>✨ {editingId ? 'Edit Prompt' : 'Add New Prompt'}</h2>

          {/* Import / Export */}
          <div className="prompt-toolbar">
            <button className="toolbar-btn"
                    onClick={() => fileInputRef.current?.click()}>
              📥 Import
            </button>
            <button className="toolbar-btn"
                    onClick={handleExport}
                    disabled={prompts.length === 0}>
              📤 Export
            </button>
            <input
              type="file"
              accept=".json,application/json,.csv,text/csv"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>

          {/* Inputs */}
          <div className="input-group">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Prompt title (optional)"
              className="prompt-title-input"
            />
            <textarea
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder={`Enter your prompt here…

Example:
You are a helpful AI assistant. Please help me write a professional email to…`}
              rows={6}
              className="prompt-textarea"
            />
            <input
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="prompt-tags-input"
            />

            <div style={{ display: 'flex', alignItems: 'center' }}>
              <button
                onClick={addPrompt}
                className="add-button"
                disabled={!newPrompt.trim() || isLoading}
              >
                {editingId
                  ? (isLoading ? '⏳ Saving…' : '💾 Save Changes')
                  : (isLoading ? '⏳ Adding…' : '➕ Add Prompt')}
              </button>

              {editingId && (
                <button
                  className="cancel-edit-btn"
                  onClick={() => {
                    setEditingId(null);
                    setNewTitle(''); setNewPrompt(''); setNewTags('');
                  }}
                >
                  ✖️ Cancel
                </button>
              )}
            </div>
          </div>
        </div>

        {/* --- Saved prompts list --- */}
        <div className="prompts-section">
          <div className="section-header">
            <h2>📚 Saved Prompts</h2>
            <span className="prompt-count">
              {prompts.length} prompt{prompts.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Search */}
          <div className="prompt-search">
            <input
              type="text"
              value={searchQuery}
              placeholder="🔍 Search prompts by text or tag…"
              onChange={(e) => setSearchQuery(e.target.value)}
              className="prompt-search-input"
            />
          </div>

          {/* List */}
          <div className="prompts-list">
            {filteredPrompts.length === 0 ? (
              <div className="no-prompts">
                <div className="no-prompts-icon">📝</div>
                <h3>No prompts saved yet</h3>
                <p>Add your first prompt above to get started!</p>
              </div>
            ) : (
              filteredPrompts.map((prompt) => (
                <div key={prompt.id} className="prompt-card">
                  <div className="prompt-header">
                    <h3 className="prompt-title">{prompt.title}</h3>
                    <div className="prompt-actions">
                      <button
                        onClick={() => copyToClipboard(prompt.content)}
                        className="action-button copy-button"
                        title="Copy to clipboard">
                        📋
                      </button>

                      {/* EDIT */}
                      <button
                        onClick={() => {
                          setNewTitle(prompt.title.replace(/\s+v\d+$/i, ''));
                          setNewPrompt(prompt.content);
                          setNewTags(prompt.tags.join(', '));
                          setEditingId(prompt.id);
                        }}
                        className="action-button edit-button"
                        title="Edit prompt">
                        ✏️
                      </button>

                      {/* DELETE */}
                      <button
                        onClick={() => deletePrompt(prompt.id)}
                        className="action-button delete-button"
                        title="Delete prompt">
                        🗑️
                      </button>
                    </div>
                  </div>

                  <div className="prompt-content">{prompt.content}</div>

                  {prompt.tags?.length > 0 && (
                    <div className="prompt-tags">
                      {prompt.tags.map((tag) => (
                        <span key={tag} className="tag-chip">{tag}</span>
                      ))}
                    </div>
                  )}

                  <div className="prompt-meta">
                    Created:&nbsp;
                    {new Date(prompt.created_at).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </main>

      <footer className="app-footer" />
    </div>
  );
}

export default App;
