"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { BASE_PATH } from "@/lib/base-path";
import type { AdminNews as News } from "@/lib/types";

const CHECK_MS = 5_000;

const Latest = createContext<News>({ at: 0, chats: {}, reports: [] });
/** What's going on right now. */
export const useNews = () => use(Latest);

const some = (count: number, what: string) => (count === 0 ? [] : [`${count} new ${what}${count === 1 ? "" : "s"}`]);

function whatsNew(seen: News, now: News) {
  const chats = Object.keys(now.chats).filter((id) => !(id in seen.chats)).length;
  const messages = Object.entries(now.chats).reduce((sum, [id, count]) => sum + Math.max(0, count - (seen.chats[id] ?? count)), 0);
  const reports = now.reports.filter((id) => !seen.reports.includes(id)).length;
  return {
    text: [...some(reports, "report"), ...some(chats, "chat"), ...some(messages, "message")].join(", "),
    href: chats || messages ? "/admin/active" : "/admin/reports",
  };
}

/** Admin pages hold still while they're being read. A popup says when there's something new. */
export function AdminNews({ initial, children }: { initial: News; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [now, setNow] = useState(initial);
  const [seen, setSeen] = useState(initial); // What the page shows already, or was dismissed.
  const [loaded, setLoaded] = useState(initial.at);
  if (loaded !== initial.at) {
    setLoaded(initial.at);
    setSeen(initial);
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
      if (first) setSeen(news);
      first = false;
    }
    void check();
    const timer = setInterval(check, CHECK_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [path]);

  const fresh = whatsNew(seen, now);

  function show() {
    setSeen(now);
    if (path !== fresh.href) router.push(fresh.href);
    router.refresh();
  }

  return (
    <Latest value={now}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center px-4">
        {fresh.text && (
          <div className="pointer-events-auto flex animate-pop items-center gap-2 rounded-xl bg-night py-2 pr-2 pl-4 text-white shadow-lg ring-1 ring-white/20">
            <p className="font-semibold tabular-nums">{fresh.text}</p>
            <button onClick={show} className="h-9 rounded-lg bg-mint px-4 font-semibold text-ink hover:bg-white">
              Show
            </button>
            <button onClick={() => setSeen(now)} className="h-9 rounded-lg px-3 font-semibold hover:bg-night-soft">
              Dismiss
            </button>
          </div>
        )}
      </div>
    </Latest>
  );
}
