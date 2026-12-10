import type { TraceEvent } from "@surfaces-ui/trace";
import { useEffect, useMemo, useState } from "react";
import { type FeedMessageJson, LiveFeed } from "./feed.js";

export type FeedStatus = "off" | "connecting" | "live" | "lost";

export interface LiveFeedState {
  events: readonly TraceEvent[];
  names: Record<string, string>;
  status: FeedStatus;
  /** Where harnesses post: the page's own server, or the desktop app's feed port. */
  base: string;
  sources: string[];
  /** Whether a Diorama server is behind the page (the dev server or the desktop app); a static site has none. */
  server: boolean | undefined;
  /** Forget what the feed holds, here and on the server. */
  clear(): void;
}

/**
 * Follows the live feed while `on`: what the server keeps first, then each message as it comes. A lost stream is
 * reopened from the last message read. Updates reach React at most a few times a second, however busy the feed.
 */
export function useLiveFeed(on: boolean): LiveFeedState {
  const feed = useMemo(() => new LiveFeed(), []);
  const [events, setEvents] = useState<readonly TraceEvent[]>([]);
  const [status, setStatus] = useState<FeedStatus>("off");
  const [base, setBase] = useState<string | undefined>();
  const [server, setServer] = useState<boolean | undefined>();

  useEffect(() => {
    let alive = true;
    if (import.meta.env.VITE_DIORAMA_STATIC === "true") {
      // A static site: no server, so no feed and no Loom.
      setServer(false);
      setBase("");
      return;
    }
    fetch("/api/diorama/agents")
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? (r.json() as Promise<{ feed?: string }>) : undefined))
      .then((body: { feed?: string } | undefined) => {
        if (!alive) return;
        setServer(!!body);
        setBase((body?.feed ?? "").replace(/\/$/, ""));
      })
      .catch(() => {
        if (!alive) return;
        setServer(false);
        setBase("");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!on || base === undefined || !server) {
      setStatus("off");
      return;
    }
    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let flush: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const asked = new Set<string>();
    const publish = () => {
      flush = undefined;
      setEvents(feed.events());
      // Loom's spans name a session, not its agent: ask Loom (through this page's server) once per session.
      for (const session of feed.unnamedSessions()) {
        if (asked.has(session)) continue;
        asked.add(session);
        void fetch(`/api/loom/v1/sessions/${encodeURIComponent(session)}`)
          .then((r) => (r.ok ? (r.json() as Promise<{ agentId?: string; agent_id?: string }>) : {}))
          .then((body: { agentId?: string; agent_id?: string }) => {
            const agent = body.agentId ?? body.agent_id;
            if (!agent || closed) return;
            feed.nameSession(session, agent);
            setEvents(feed.events());
          })
          .catch(() => undefined);
      }
    };
    const open = () => {
      setStatus((s) => (s === "live" ? "live" : "connecting"));
      source = new EventSource(`${base}/api/diorama/feed/stream?after=${feed.lastSeq}`);
      source.onopen = () => setStatus("live");
      source.onmessage = (e) => {
        try {
          feed.read(JSON.parse(e.data as string) as FeedMessageJson);
        } catch {
          return;
        }
        flush ??= setTimeout(publish, 250);
      };
      source.onerror = () => {
        source?.close();
        if (closed) return;
        setStatus("lost");
        retry = setTimeout(open, 2000);
      };
    };
    open();
    return () => {
      closed = true;
      source?.close();
      clearTimeout(retry);
      clearTimeout(flush);
    };
  }, [on, base, server, feed]);

  return {
    events,
    names: feed.names,
    status,
    base: base || (typeof location === "undefined" ? "" : location.origin),
    sources: [...feed.sources],
    server,
    clear: () => {
      feed.clear();
      setEvents([]);
      // Same origin: in the desktop app this is the app's own handler, which shares the feed.
      void fetch("/api/diorama/feed", { method: "DELETE" }).catch(() => undefined);
    },
  };
}
