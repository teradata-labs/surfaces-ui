import { useEffect, useState } from "react";
import { messageOf } from "../data/useRowWindow.js";

export interface QueryState<T> {
  loading: boolean;
  value?: T;
  error?: string;
}

/** Runs `load` again whenever `key` changes, dropping an answer that arrives after a newer question. */
export function useQueryState<T>(key: string, load: (signal: AbortSignal) => Promise<T>): QueryState<T> {
  const [state, setState] = useState<QueryState<T>>({ loading: true });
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
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

/** A key for a query's inputs, with the 64-bit numbers a filter may hold. */
export const queryKey = (...parts: unknown[]): string => JSON.stringify(parts, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
