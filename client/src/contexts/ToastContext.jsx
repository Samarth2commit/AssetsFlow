import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

const ToastContext = createContext(null);
const LOOKS = {
  success: [CircleCheck, 'text-success'],
  error: [CircleAlert, 'text-danger'],
  info: [Info, 'text-info'],
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);

  const removeToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const addToast = useCallback((message, type = 'success') => {
    const id = nextId.current++;
    setToasts((prev) => [...prev, { id, message, type }]);
    // Errors stay longer, as there is more to read
    setTimeout(() => removeToast(id), type === 'error' ? 8000 : 4000);
  }, [removeToast]);

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-16 z-[60] space-y-2 sm:bottom-6 sm:left-6 sm:right-auto sm:top-auto sm:w-96">
        {toasts.map((toast) => {
          const [Icon, colour] = LOOKS[toast.type] ?? LOOKS.info;
          return (
            <div key={toast.id} className="pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-surface py-3 pl-4 pr-2 shadow-overlay">
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${colour}`} aria-hidden="true" />
              <p className="min-w-0 flex-1 break-words py-0.5 text-sm">{toast.message}</p>
              <button type="button" onClick={() => removeToast(toast.id)} aria-label="Dismiss" className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-sunken hover:text-fg">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
};

export default ToastContext;
