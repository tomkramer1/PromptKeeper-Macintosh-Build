import { useEffect, useState } from 'react';
import API from '../api/axios';

function PromptList() {
  const [prompts, setPrompts] = useState([]);
  const [onlyMine, setOnlyMine] = useState(false);

  const fetchPrompts = async () => {
    const res = await API.get('/prompts/', {
      params: {
        only_mine: onlyMine
      }
    });
    setPrompts(res.data);
  };

  useEffect(() => {
    fetchPrompts();
  }, [onlyMine]);

  const downloadCSV = () => {
  API.get('/export/', {
    responseType: 'blob'
  })
  .then(res => {
    const blob = new Blob([res.data], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my_prompts.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  })
  .catch(err => {
    console.error('❌ Export error:', err.response || err.message); // 👈 ADD THIS
    alert('Export failed.');
  });
};


  return (
    <div className="bg-white p-4 shadow">
      <div className="flex justify-between items-center mb-4">
        <h2 className="font-bold">Your Prompts</h2>
        <div>
          <label className="text-sm mr-4">
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
              className="mr-2"
            />
            Show only mine
          </label>
          <button
            onClick={downloadCSV}
            className="bg-indigo-600 text-white px-3 py-1 rounded text-sm"
          >
            Export CSV
          </button>
        </div>
      </div>

      {prompts.length === 0 ? (
        <p>No prompts yet.</p>
      ) : (
        <ul>
          {prompts.map(p => (
            <li key={p.id} className="border-b py-2">
              <strong>{p.title}</strong>{' '}
              <span className="text-xs text-gray-500">v{p.version}</span>
              <div className="text-sm" dangerouslySetInnerHTML={{ __html: p.content }} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default PromptList;
