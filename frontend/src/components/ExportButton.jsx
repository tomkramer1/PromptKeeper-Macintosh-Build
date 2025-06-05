import React from 'react';
import API from '../axios';

const ExportButton = () => {
  const handleExport = async () => {
    try {
      const response = await API.get('/export/', {
        responseType: 'blob', // 👈 required for file download
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'prompts_export.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('🚨 Export failed:', error);
    }
  };

  return <button onClick={handleExport}>📤 Export Prompts</button>;
};

export default ExportButton;
