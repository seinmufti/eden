"use client";

import { useEffect } from "react";
import { BASE_PATH } from "@/lib/base-path";

let counted = false;

/** Tells the server someone reached the front page, and whether Facebook or Instagram sent them. */
export function CountVisit() {
  useEffect(() => {
    if (counted || /bot|crawl|spider|facebookexternalhit/i.test(navigator.userAgent)) return;
    counted = true;
    const fromMeta =
      new URLSearchParams(location.search).has("fbclid") ||
      /^https?:\/\/([^/]+\.)?(facebook|instagram)\.com(\/|$)/.test(document.referrer) ||
      /Instagram|FBAN|FBAV/.test(navigator.userAgent);
    fetch(`${BASE_PATH}/api/visit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromMeta }),
      keepalive: true,
    }).catch(() => {});
  }, []);
  return null;
}
