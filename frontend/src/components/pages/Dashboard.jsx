// src/components/pages/Dashboard.jsx
import ExportButton from '../ExportButton';
import ThemeToggle from '../ThemeToggle'; // ✅ Make sure this path is correct
import ExportButton from '../components/ExportButton';
import DarkModeToggle from '../components/DarkModeToggle';
import DarkModeToggle from './components/DarkModeToggle'; // adjust path if needed

const Dashboard = () => {
  return (
    <div className="p-4 bg-white dark:bg-gray-900 min-h-screen text-gray-900 dark:text-white transition-colors">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-xl font-bold">🧠 Your Prompt Vault</h1>
        <DarkModeToggle />
      </div>

      <ExportButton />
      {/* Add PromptForm and PromptList if needed */}
    </div>
  );
};

export default Dashboard;

// Add this import:
import ThemeToggle from '../ThemeToggle'; // ✅ Adjust path as needed

<div className="flex justify-between items-center mb-6">
  <h1 className="text-2xl font-bold">🧠 Your Prompt Vault</h1>
  <ThemeToggle />
</div>
