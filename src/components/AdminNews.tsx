"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BASE_PATH } from "@/lib/base-path";
import type { AdminNews as News, MatchChat } from "@/lib/types";

const CHECK_MS = 3_000;
const ACTIVE = "/admin/active";

/** The ids of what somebody has seen, or doesn't want to hear about. */
type Seen = { chats: string[]; reports: number[] };
const everything = ({ chats, reports }: News): Seen => ({ chats: chats.map(({ id }) => id), reports });

type Shared = { news: News; showing: (chats: MatchChat[]) => void };
const Latest = createContext<Shared>({ news: { at: 0, chats: [], reports: [] }, showing: () => {} });
/** What's going on right now, and a way to say which chats are on the page. */
export const useNews = () => use(Latest);

const some = (count: number, what: string) => (count === 0 ? [] : [`${count} ${what}${count === 1 ? "" : "s"}`]);

function whatsNew(seen: Seen, now: News, path: string) {
  const chats = now.chats.filter(({ id }) => !seen.chats.includes(id)).length;
  const reports = now.reports.filter((id) => !seen.reports.includes(id)).length;
  // Only worth saying where they're still on the page.
  const ended = path === ACTIVE ? seen.chats.filter((id) => !now.chats.some((chat) => chat.id === id)).length : 0;
  return {
    text: [...some(reports, "new report"), ...some(chats, "new chat"), ...some(ended, "ended chat")].join(", "),
    href: chats || ended ? ACTIVE : "/admin/reports",
  };
}

/** Admin pages hold still while they're being read. A popup says when there's something new. */
export function AdminNews({ initial, children }: { initial: News; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [now, setNow] = useState(initial);
  const [seen, setSeen] = useState(() => everything(initial)); // What the page shows already, or was dismissed.
  const [loaded, setLoaded] = useState(initial.at);
  if (loaded !== initial.at) {
    setLoaded(initial.at);
    setSeen(everything(initial));
    if (now.at < initial.at) setNow(initial);
  }
  const opened = useRef(path);

  useEffect(() => {
    let stopped = false;
    // Another page was opened, without loading the menu again. What's there by then is on it already.
    let first = opened.current !== path;
    opened.current = path;
    async function check() {
      if (document.hidden && !first) return;
      const response = await fetch(`${BASE_PATH}/api/admin-news`).catch(() => null);
      const news: News | null = response?.ok ? await response.json().catch(() => null) : null;
      if (stopped || !news) return;
      setNow(news);
      // The active chats say for themselves which ones are on the page.
      if (first) setSeen((seen) => (path === ACTIVE ? { ...seen, reports: news.reports } : everything(news)));
      first = false;
    }
    void check();
    const timer = setInterval(check, CHECK_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [path]);

  const showing = useCallback((chats: MatchChat[]) => setSeen((seen) => ({ ...seen, chats: chats.map(({ id }) => id) })), []);
  const shared = useMemo(() => ({ news: now, showing }), [now, showing]);
  const fresh = whatsNew(seen, now, path);

  function show() {
    setSeen(everything(now));
    if (path !== fresh.href) router.push(fresh.href);
    router.refresh();
  }

  return (
    <Latest value={shared}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4">
        {fresh.text && (
          <div className="pointer-events-auto flex animate-pop items-center gap-2 rounded-xl bg-night py-2 pr-2 pl-4 text-white shadow-lg ring-1 ring-white/20">
            <p className="font-semibold tabular-nums">{fresh.text}</p>
            <button onClick={show} className="h-9 rounded-lg bg-mint px-4 font-semibold text-ink hover:bg-white">
              Show
            </button>
            <button onClick={() => setSeen(everything(now))} className="h-9 rounded-lg px-3 font-semibold hover:bg-night-soft">
              Dismiss
            </button>
          </div>
        )}
      </div>
    </Latest>
  );
}
