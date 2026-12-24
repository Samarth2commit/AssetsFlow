import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

// Create custom axios instance
const api = axios.create({
  baseURL: API_BASE_URL, // Uses Vite proxy in dev, VITE_API_URL in production
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Send cookies (refresh token) automatically
});

let accessToken = '';

export const setAccessToken = (token) => {
  accessToken = token;
};

export const getAccessToken = () => {
  return accessToken;
};

// Request Interceptor: Attach token if exists
api.interceptors.request.use(
  (config) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle token expiration (401)
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // A 401 from login means a wrong password, not an expired session. Refresh must not retry itself.
    if (/\/api\/(auth\/(login|signup|refresh|forgot-password|reset-password)|demo\/start)/.test(originalRequest.url)) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const response = await axios.post(`${API_BASE_URL}/api/auth/refresh`, {}, { withCredentials: true });
        const { accessToken: newToken } = response.data.data;

        setAccessToken(newToken);
        processQueue(null, newToken);

        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        // Clear token and fire a custom event to notify AuthContext to logout
        setAccessToken('');
        window.dispatchEvent(new Event('auth-logout'));
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

/** The free server sleeps when nobody uses it. Until it answers, ask again for up to a minute and a half. */
export const whenAwake = async (request) => {
  const giveUpAt = Date.now() + 90_000;
  for (;;) {
    try {
      return await request();
    } catch (error) {
      const isAsleep = !error.response || [502, 503, 504].includes(error.response.status);
      if (!isAsleep || Date.now() > giveUpAt) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 3000); });
    }
  }
};

export default api;
