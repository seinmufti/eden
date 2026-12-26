import type { ReactNode } from "react";

/** A titled box on an admin page. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 overflow-hidden rounded-lg border border-curb bg-paper">
      <h2 title={title} className="truncate border-b border-curb px-4 py-2.5 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="px-4 py-8 text-center text-muted">{children}</p>;
