"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNews } from "./AdminNews";

export function AdminNav() {
  const path = usePathname();
  const news = useNews();
  const pages = [
    { href: "/admin", name: "Overview", count: 0 },
    { href: "/admin/active", name: "Active chats", count: Object.keys(news.chats).length, color: "bg-mint" },
    { href: "/admin/archive", name: "Archive", count: 0 },
    { href: "/admin/reports", name: "Reports", count: news.reports.length, color: "bg-pink" },
    { href: "/admin/feedback", name: "Feedback", count: 0 },
  ];
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto p-2 md:flex-col md:p-3">
      {pages.map(({ href, name, count, color }) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="flex h-10 shrink-0 items-center gap-2 rounded-md px-3 font-semibold text-white/75 hover:bg-night-soft hover:text-white aria-[current]:bg-night-soft aria-[current]:text-white md:justify-between"
        >
          {name}
          {count > 0 && <span className={`min-w-6 rounded-full px-1.5 text-center text-sm text-ink tabular-nums ${color}`}>{count}</span>}
        </Link>
      ))}
    </nav>
  );
}
