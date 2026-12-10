import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { label as text } from "../locale/locale.js";
import type { StatusTone } from "./StatusBadge.js";

export interface ToastOptions {
  /** "neutral" (the default), "success", "warning" or "danger". */
  tone?: Exclude<StatusTone, "info">;
  /** One thing to do about it, usually Undo. A toast with an action stays at least ten seconds. */
  action?: { label: string; onSelect(): void };
  /** How long it stays, in milliseconds. Defaults to 4 seconds, 10 with an action. Zero keeps it until dismissed. */
  duration?: number;
}

interface ToastEntry extends ToastOptions {
  id: number;
  message: ReactNode;
}

/** Shows a toast and returns the function that takes it away early. */
export type ShowToast = (message: ReactNode, options?: ToastOptions) => () => void;

const ToastContext = createContext<ShowToast | null>(null);

export interface ToastProviderProps {
  children: ReactNode;
  /** How many may show at once; an older one leaves when a new one would pass this. Defaults to 3. */
  limit?: number;
  /** Where the toasts sit in the window. Defaults to the bottom centre. */
  placement?: "bottom" | "bottom-end" | "top" | "top-end";
}

/**
 * Holds an app's toasts: put it once around the app, and anything inside calls `useToast()`. The toasts are drawn
 * in one live region, so each is announced when it appears without moving focus; they pause while pointed at or
 * holding focus, and each has a button that takes it away.
 */
export function ToastProvider({ children, limit = 3, placement = "bottom" }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const next = useRef(1);
  const [paused, setPaused] = useState(false);
  const remove = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback<ShowToast>(
    (message, options) => {
      const id = next.current++;
      setToasts((all) => [...all, { id, message, ...options }].slice(-limit));
      return () => remove(id);
    },
    [limit, remove],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="sf-toasts" data-placement={placement} role="region" aria-label={text("toast.region")} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
        <div role="status" aria-live="polite" className="sf-toasts-list">
          {toasts.map((toast) => (
            <ToastView key={toast.id} toast={toast} paused={paused} onDone={() => remove(toast.id)} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ toast, paused, onDone }: { toast: ToastEntry; paused: boolean; onDone(): void }) {
  const duration = toast.duration ?? (toast.action ? 10_000 : 4000);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (paused || duration <= 0) return undefined;
    const timer = setTimeout(() => done.current(), duration);
    return () => clearTimeout(timer);
  }, [paused, duration]);
  return (
    <div className="sf-toast" data-tone={toast.tone && toast.tone !== "neutral" ? toast.tone : undefined}>
      {toast.tone && toast.tone !== "neutral" && <span className="sf-notice-mark" aria-hidden="true" />}
      <span className="sf-toast-message">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="sf-toast-action"
          onClick={() => {
            toast.action?.onSelect();
            onDone();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="sf-dialog-close sf-toast-close" aria-label={text("notice.dismiss")} title={text("notice.dismiss")} onClick={onDone}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>
  );
}

/**
 * `toast(message, options)`: a passing word that something a person just did has worked ("Copied", "Removed", with
 * Undo). Needs a `ToastProvider` above. Not for anything that must be read or acted on: that is a `Notice`, which
 * stays.
 */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  // Without a provider there is nowhere to draw one. Saying so beats a toast that silently never shows.
  return useMemo(
    () =>
      show ??
      (() => {
        throw new Error("useToast needs a <ToastProvider> around the app.");
      }),
    [show],
  );
}
