"use client";

import { useLayoutEffect, useRef } from "react";

export type Choice = "Reply" | "Mention" | "Like" | "Unlike" | "Copy" | "Block or report";

const EDGE = 8;

/** What can be done with a message, next to where it was clicked or held. Mount it to open it. */
export function MessageMenu({
  x,
  y,
  choices,
  onChoose,
  onClose,
}: {
  x: number;
  y: number;
  choices: Choice[];
  onChoose: (choice: Choice) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.focus(); // Rather than the first choice, which would look picked already.
    const { width, height } = element.getBoundingClientRect();
    element.style.left = `${Math.max(EDGE, Math.min(x, innerWidth - width - EDGE))}px`;
    element.style.top = `${Math.max(EDGE, Math.min(y, innerHeight - height - EDGE))}px`;
    return () => element.close();
  }, [x, y]);

  const outside = (target: EventTarget) => target === dialog.current;

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label="Message options"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => outside(event.target) && onClose()}
      onMouseDown={(event) => event.button === 2 && outside(event.target) && onClose()}
      onContextMenu={(event) => event.preventDefault()}
      className="right-auto bottom-auto m-0 max-h-[calc(100svh-1rem)] w-48 rounded-xl border border-line bg-paper text-ink shadow-lg outline-none! select-none backdrop:bg-transparent"
    >
      <div className="flex flex-col p-1.5">
        {choices.map((choice) => (
          <button
            key={choice}
            onClick={() => {
              // First, because closing puts the focus back where it was.
              dialog.current?.close();
              onClose();
              onChoose(choice);
            }}
            className="h-11 rounded-lg px-3 text-left font-semibold hover:bg-curb sm:h-9 sm:text-sm"
          >
            {choice}
          </button>
        ))}
      </div>
    </dialog>
  );
}
