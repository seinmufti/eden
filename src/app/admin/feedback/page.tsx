import { Empty } from "@/components/Panel";
import { requireAdmin } from "@/lib/admin";
import { callAs } from "@/lib/db";

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function FeedbackPage() {
  const feedback = await callAs<{ id: number; author_name: string; body: string }[]>(await requireAdmin(), "recent_feedback");
  return (
    <>
      <h1 className="text-2xl font-bold">Feedback</h1>
      <div className="rounded-lg border border-curb bg-paper">
        {feedback.length === 0 && <Empty>Nothing yet.</Empty>}
        <ul className="divide-y divide-curb">
          {feedback.map((item) => (
            <li key={item.id} className="px-4 py-3">
              <p className="text-sm font-semibold">{item.author_name}</p>
              <p dir="auto" className="break-words whitespace-pre-wrap">
                {item.body}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
