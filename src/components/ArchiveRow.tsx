"use client";

import { useState } from "react";
import { chatTitle, length, when } from "@/lib/chat-report";
import type { MatchChat } from "@/lib/types";
import { Transcript } from "./Transcript";

/** A finished chat, which opens right below its row. */
export function ArchiveRow({ chat }: { chat: MatchChat }) {
  const [open, setOpen] = useState(false);
  const title = chatTitle(chat);
  return (
    <>
      <tr className={`relative hover:bg-pavement ${open ? "bg-pavement" : ""}`}>
        <td className="px-4 py-2">
          <button aria-expanded={open} onClick={() => setOpen(!open)} className="cursor-pointer font-semibold after:absolute after:inset-0">
            <span aria-hidden className="mr-2 inline-block w-3 text-muted">
              {open ? "▾" : "▸"}
            </span>
            {title}
          </button>
        </td>
        <td className="px-4 py-2">{chat.mode === "voice" ? "Voice" : "Text"}</td>
        <td className="px-4 py-2">{when(chat.began_at)}</td>
        <td className="px-4 py-2">{length(chat.seconds ?? 0)}</td>
        <td className="px-4 py-2">{chat.messages.length}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} className="p-0">
            {/* As wide as what's on screen, however wide the table is. */}
            <section aria-label={title} className="sticky left-0 w-[calc(100vw-2.125rem)] text-base whitespace-normal md:w-[calc(100vw-17.125rem)]">
              <Transcript chat={chat} />
            </section>
          </td>
        </tr>
      )}
    </>
  );
}
