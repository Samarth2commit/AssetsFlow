import { contextStore } from '../utils/contextStore.js';
import { visitorOf } from './limits.middleware.js';

export const requestContextMiddleware = (req, res, next) => {
  const ipAddress = visitorOf(req);
  const browser = (req.headers['user-agent'] || 'Unknown Browser').slice(0, 300);

  // Run subsequent middlewares and routes inside this AsyncLocalStorage scope
  contextStore.run({ user: null, ipAddress, browser }, () => {
    next();
  });
};

/**
 * Helper to update user in current context after JWT authorization
 */
export const setContextUser = (user) => {
  const store = contextStore.getStore();
  if (store) {
    store.user = user;
  }
};
