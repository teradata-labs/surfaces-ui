import { useCallback, useEffect, useState } from "react";
import { messageOf } from "../data/useRowWindow.js";

export interface QueryState<T> {
  loading: boolean;
  value?: T;
  error?: string;
}

/** Runs `load` again whenever `key` changes, dropping an answer that arrives after a newer question. */
export function useQueryState<T>(key: string, load: (signal: AbortSignal) => Promise<T>): QueryState<T> & { retry(): void } {
  const [state, setState] = useState<QueryState<T>>({ loading: true });
  // Counted up by `retry`, so the same query is asked once more ("Try again" on a failure).
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    load(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setState({ loading: false, value });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ loading: false, error: messageOf(error) });
      },
    );
    return () => controller.abort();
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, retry };
}

/** A key for a query's inputs, with the 64-bit numbers a filter may hold. */
export const queryKey = (...parts: unknown[]): string => JSON.stringify(parts, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
