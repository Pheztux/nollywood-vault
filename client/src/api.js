export const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const headers = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`
});
