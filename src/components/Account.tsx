"use client";

import { useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { EmailForm } from "./EmailForm";

export function Account({ email }: { email: string | null }) {
  const [failed, setFailed] = useState(false);

  async function logOut() {
    const response = await fetch(`${BASE_PATH}/api/email`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) location.reload();
    else setFailed(true);
  }

  if (!email) {
    return (
      <details className="rounded-3xl bg-bed p-5 sm:p-6">
        <summary className="cursor-pointer font-display text-xl font-bold">You&apos;re a guest. Register to keep your nickname</summary>
        <p className="mt-2 mb-5 max-w-prose text-mist">
          It lets you add friends and log in on other devices. As a guest, you start over if you clear your cookies.
        </p>
        <div className="max-w-sm">
          <EmailForm />
        </div>
      </details>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-mist">
      <p className="min-w-0 break-words">Logged in as {email}</p>
      <button onClick={logOut} className="underline hover:text-petal">
        Log out
      </button>
      {failed && (
        <p role="alert" className="text-alert">
          That didn&apos;t work. Try again in a moment.
        </p>
      )}
    </div>
  );
}
