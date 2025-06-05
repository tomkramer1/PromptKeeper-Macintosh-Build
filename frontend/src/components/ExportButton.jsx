import React from "react";
import API from "../api/axios";


const ExportButton = () => {
  const handleExport = async () => {
    try {
      const response = await API.get("/export/", {
        responseType: "blob",
      });

      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "prompts_export.csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error("❌ Export failed:", err);
    }
  };

  return (
    <button
      onClick={handleExport}
      className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
    >
      Export CSV
    </button>
  );
};

export default ExportButton;
