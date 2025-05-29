import { useState } from 'react';
import API from '../api/axios';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';

function PromptForm() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const submitPrompt = async () => {
    try {
      await API.post('/prompts/', {
        user: 'anonymous',
        title,
        content
      });
      alert('Prompt submitted!');
      setTitle('');
      setContent('');
    } catch (err) {
      alert('Error submitting prompt');
    }
  };

  return (
    <div className="bg-white p-4 shadow mb-4">
      <h2 className="font-bold mb-2">Submit New Prompt</h2>
      <input
        className="border w-full p-2 mb-2"
        placeholder="Prompt Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <ReactQuill
        value={content}
        onChange={setContent}
        className="mb-4 bg-white"
        theme="snow"
        placeholder="Write your rich prompt here..."
      />
      <button
        onClick={submitPrompt}
        className="bg-green-600 text-white px-4 py-2 rounded"
      >
        Submit
      </button>
    </div>
  );
}

export default PromptForm;
