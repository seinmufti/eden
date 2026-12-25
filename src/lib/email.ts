import "server-only";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const local = () => process.env.NODE_ENV === "development";

/** Email log-in stays hidden until this is true. */
export const emailIsSetUp = () => local() || Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** What to tell the rooms: a member, a guest who could register, or neither. */
export const accountsFor = (status: { email: string | null }) =>
  status.email ? "member" : emailIsSetUp() ? "guest" : "off";

/** Emails a log-in code. During development it is only printed, never sent. */
export async function sendCode(to: string, code: string) {
  if (local()) {
    console.log(`Log-in code for ${to}: ${code}`);
    const outbox = process.env.EMAIL_OUTBOX; // Where the browser tests look.
    if (outbox) {
      await mkdir(dirname(outbox), { recursive: true });
      await appendFile(outbox, `${to} ${code}\n`);
    }
    return;
  }
  await send({
    from: process.env.EMAIL_FROM,
    to,
    subject: `${code} is your Stroll code`,
    text: `Your Stroll code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, ignore this email.`,
  });
}

/** Emails someone's feedback to FEEDBACK_EMAIL. Without a domain of our own,
 * Resend's test address can still write to the owner of the Resend account. */
export async function emailFeedback(name: string, text: string) {
  const to = process.env.FEEDBACK_EMAIL;
  if (local()) return console.log(`Feedback from ${name}: ${text}`);
  if (!to || !process.env.RESEND_API_KEY) return;
  await send({
    from: process.env.EMAIL_FROM || "Stroll <onboarding@resend.dev>",
    to,
    subject: `Stroll feedback from ${name}`,
    text,
  });
}

async function send({ to, ...email }: { from?: string; to: string; subject: string; text: string }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...email, to: [to] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}
