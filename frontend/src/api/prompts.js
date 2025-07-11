// src/api/prompts.js
import API from "./axios";

export const updatePrompt = (id, data) =>
  API.put(`/prompts/${id}`, data);
