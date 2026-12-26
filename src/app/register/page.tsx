import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Entrance } from "@/components/Entrance";
import { Front } from "@/components/Front";
import { emailIsSetUp } from "@/lib/email";
import { HIDDEN } from "@/lib/site";
import { requireVisitor } from "@/lib/visitor";

export const metadata = HIDDEN;

export default function RegisterPage() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Register />
    </Suspense>
  );
}

/** For guests who want an account. Newcomers register on the front page. */
async function Register() {
  const { status } = await requireVisitor();
  if (status.email || !emailIsSetUp()) redirect("/");
  return (
    <Front>
      <div className="flex flex-col gap-4">
        <Entrance email nickname={status.nickname} />
        <Link href="/" className="self-center underline">
          Stay a guest
        </Link>
      </div>
    </Front>
  );
}
