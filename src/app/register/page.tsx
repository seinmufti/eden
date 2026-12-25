import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EmailForm } from "@/components/EmailForm";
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

/** For guests who want a username of their own. Newcomers register on the front page. */
async function Register() {
  const { status } = await requireVisitor();
  if (status.email || !emailIsSetUp()) redirect("/");
  return (
    <Front>
      <div className="flex flex-col gap-4">
        <h2 className="text-xl leading-tight font-bold">Get a username</h2>
        <EmailForm nickname={status.nickname} />
        <Link href="/" className="self-center underline">
          Stay a guest
        </Link>
      </div>
    </Front>
  );
}
