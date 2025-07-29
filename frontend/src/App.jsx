/* ---------- imports ---------- */
import { useState, useEffect, useRef } from 'react';
import './App.css';
import ThemeToggle from './ThemeToggle';
import Papa from 'papaparse';   // CSV helper

function App() {
  /* ── state ── */
  const [prompts, setPrompts]         = useState([]);
  const [newTitle, setNewTitle]       = useState('');
  const [newPrompt, setNewPrompt]     = useState('');
  const [newTags, setNewTags]         = useState('');
  const [isLoading, setIsLoading]     = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const fileInputRef                  = useRef(null);

  /* ── load saved prompts once ── */
  useEffect(() => {
    const saved = localStorage.getItem('promptkeeper-prompts');
    if (saved) setPrompts(JSON.parse(saved));
  }, []);

  const savePrompts = (list) =>
    localStorage.setItem('promptkeeper-prompts', JSON.stringify(list));

  /* ---------- EXPORT ---------- */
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

  /* ---------- IMPORT ---------- */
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
            id: Date.now() + Math.random(),
            title: row.title || 'Untitled Prompt',
            content: row.content || '',
            tags: (row.tags ?? '')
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
          setSearchQuery('');            // clear any active search
        } else {
          alert('Invalid file format – expected CSV or JSON.');
        }
      } catch {
        alert('Failed to parse the selected file.');
      }
    };

    reader.readAsText(file);
    e.target.value = '';
  };

  /* ---------- add / delete ---------- */
  const addPrompt = () => {
    if (!newPrompt.trim()) return;
    setIsLoading(true);

    const prompt = {
      id:         Date.now(),
      title:      newTitle.trim() || 'Untitled Prompt',
      content:    newPrompt.trim(),
      tags:       newTags.split(',').map((t) => t.trim()).filter(Boolean),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const updated = [prompt, ...prompts];
    setPrompts(updated);
    savePrompts(updated);

    setNewTitle('');
    setNewPrompt('');
    setNewTags('');
    setIsLoading(false);
  };

  const deletePrompt = (id) => {
    const updated = prompts.filter((p) => p.id !== id);
    setPrompts(updated);
    savePrompts(updated);
  };

  /* ---------- filtering ---------- */
  const filteredPrompts = prompts.filter(({ title, content, tags }) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      title.toLowerCase().includes(q) ||
      content.toLowerCase().includes(q) ||
      (tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  });

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  /* ---------- UI ---------- */
  return (
    <div className="App">
      {/* ───── header ───── */}
      <header className="app-header">
        <div className="header-content">
          <h1>🔖 PromptKeeper</h1>
          <p className="subtitle">Organize and manage your AI prompts</p>
        </div>
        <ThemeToggle />
      </header>

      {/* ───── main ───── */}
      <main className="main-content">
        {/* add prompt */}
        <div className="prompt-input-section">
          <h2>✨ Add New Prompt</h2>

          {/* import / export buttons */}
          <div className="prompt-toolbar">
            <button
              className="toolbar-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              📥 Import
            </button>
            <button
              className="toolbar-btn"
              onClick={handleExport}
              disabled={prompts.length === 0}
            >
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

          {/* inputs */}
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
            <button
              onClick={addPrompt}
              className="add-button"
              disabled={!newPrompt.trim() || isLoading}
            >
              {isLoading ? '⏳ Adding…' : '➕ Add Prompt'}
            </button>
          </div>
        </div>

        {/* saved prompts */}
        <div className="prompts-section">
          <div className="section-header">
            <h2>📚 Saved Prompts</h2>
            <span className="prompt-count">
              {prompts.length} prompt{prompts.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* search bar */}
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="🔍 Search prompts by title, text, or tag…"
            className="prompt-search-input"
          />

          <div className="prompts-list">
            {filteredPrompts.length === 0 ? (
              <div className="no-prompts">
                <div className="no-prompts-icon">📝</div>
                <h3>
                  {searchQuery ? 'No prompts match your search' : 'No prompts saved yet'}
                </h3>
                <p>
                  {searchQuery
                    ? 'Try a different keyword or clear the search box.'
                    : 'Add your first prompt above to get started!'}
                </p>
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
                        title="Copy to clipboard"
                      >
                        📋
                      </button>
                      <button
                        onClick={() => deletePrompt(prompt.id)}
                        className="action-button delete-button"
                        title="Delete prompt"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>

                  <div className="prompt-content">{prompt.content}</div>

                  {prompt.tags?.length > 0 && (
                    <div className="prompt-tags">
                      {prompt.tags.map((tag) => (
                        <span key={tag} className="tag-chip">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="prompt-meta">
                    Created:&nbsp;
                    {prompt.created_at
                      ? new Date(prompt.created_at).toLocaleString()
                      : 'Unknown'}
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
