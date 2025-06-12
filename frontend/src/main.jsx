import './index.css';
import React        from 'react';
import ReactDOM     from 'react-dom/client';
import App          from './App.jsx';
import { ThemeProvider } from './Context/ThemeContext';

ReactDOM.createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
);
