import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EmailForm } from "@/components/EmailForm";
import { Face } from "@/components/Faces";
import { Front } from "@/components/Front";
import { emailIsSetUp } from "@/lib/email";
import { requireVisitor } from "@/lib/visitor";

export default function RegisterPage() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Register />
    </Suspense>
  );
}

/** For guests who want to keep their nickname. Newcomers register on the front page. */
async function Register() {
  const { status } = await requireVisitor();
  if (status.email || !emailIsSetUp()) redirect("/");
  return (
    <Front>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Face name={status.nickname} className="size-12" />
          <h2 className="min-w-0 text-xl leading-tight font-bold break-words">Keep your nickname, {status.nickname}</h2>
        </div>
        <p className="text-sm text-muted">Register to add friends and log in on other devices.</p>
        <EmailForm />
        <Link href="/" className="self-center underline">
          Stay a guest
        </Link>
      </div>
    </Front>
  );
}
