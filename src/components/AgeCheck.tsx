/** The 18+ box, and the one thing people should know before they chat. Enter ticks it, and once it's ticked, Enter sends the form as usual. */
export function AgeCheck({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-center gap-3 self-start">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || checked) return;
            event.preventDefault();
            onChange(true);
          }}
          required
          className="size-5 shrink-0 accent-night"
        />
        {/* Kept out of search results, where it makes Stroll sound like an adult site. */}
        <span data-nosnippet>I&apos;m 18 or older</span>
      </label>
      <p className="text-sm text-muted">Chats can be reviewed by Stroll.</p>
    </div>
  );
}
