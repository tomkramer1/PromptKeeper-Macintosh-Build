// frontend/src/api.js
/**
 * API service for communicating with the FastAPI backend
 */

const API_BASE_URL = 'http://127.0.0.1:8000/api';

class ApiService {
  constructor() {
    this.baseURL = API_BASE_URL;
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    };

    try {
      const response = await fetch(url, config);
      
      if (!response.ok) {
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
      }

      // Handle 204 No Content responses
      if (response.status === 204) {
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error('API Request Error:', error);
      throw error;
    }
  }

  // Check if backend is available
  async healthCheck() {
    try {
      const response = await fetch(`${this.baseURL.replace('/api', '')}/health`);
      return response.ok;
    } catch (error) {
      return false;
    }
  }

  // Prompts API methods
  async getPrompts() {
    return this.request('/prompts');
  }

  async createPrompt(prompt) {
    return this.request('/prompts', {
      method: 'POST',
      body: JSON.stringify(prompt),
    });
  }

  async updatePrompt(id, prompt) {
    return this.request(`/prompts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(prompt),
    });
  }

  async deletePrompt(id) {
    return this.request(`/prompts/${id}`, {
      method: 'DELETE',
    });
  }

  async searchPrompts(params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        searchParams.append(key, value);
      }
    });

    return this.request(`/prompts/search?${searchParams.toString()}`);
  }

  async exportPrompts() {
    try {
      const response = await fetch(`${this.baseURL}/prompts/export`);
      if (!response.ok) {
        throw new Error('Export failed');
      }
      return response.blob();
    } catch (error) {
      console.error('Export Error:', error);
      throw error;
    }
  }

  async importPrompts(file) {
    const formData = new FormData();
    formData.append('file', file);

    return this.request('/prompts/import', {
      method: 'POST',
      body: formData,
      headers: {}, // Remove Content-Type to let browser set it with boundary
    });
  }
}

export default new ApiService();