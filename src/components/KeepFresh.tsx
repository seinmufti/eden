"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Loads the page's numbers and lists again every few seconds, while it's on screen. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
