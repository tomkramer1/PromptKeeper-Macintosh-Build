// frontend/src/api/axios.js
// Axios singleton. Uses VITE_API_URL in dev; falls back to same‑origin in Docker/Fly.
// IMPORTANT: keep this file lean—do not paste backend code here.

import axios from "axios";

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "", // "" ⇒ same host/port
  withCredentials: true,                        // keep cookies if you add them later
});

API.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default API;