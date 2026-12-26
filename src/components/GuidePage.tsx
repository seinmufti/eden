import Link from "next/link";
import { GUIDES, type Guide } from "@/lib/guides";
import { jsonLd } from "@/lib/site";
import { Face, Wordmark } from "./Faces";

/** Links to the pages that explain Stroll, except the one we're on. */
export function GuideLinks({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <nav aria-label="About Stroll" className={`flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted ${className}`}>
      {Object.values(GUIDES)
        .filter(({ path }) => path !== current)
        .map(({ path, link }) => (
          <Link key={path} href={path} className="hover:text-ink hover:underline">
            {link}
          </Link>
        ))}
    </nav>
  );
}

const Start = () => (
  <Link href="/" className="flex h-11 items-center self-start rounded-lg bg-mint px-6 font-bold text-ink hover:bg-white">
    Start strolling
  </Link>
);

export function GuidePage({ guide }: { guide: Guide }) {
  const questions = {
    "@type": "FAQPage",
    mainEntity: guide.questions.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
  return (
    <main className="flex-1">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(questions)} />
      <header className="bg-night text-white [--outside:#fff]">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-6 sm:px-8 sm:py-10">
          <Link href="/" aria-label="Stroll" className="self-start text-2xl">
            <Wordmark bare />
          </Link>
          <h1 className="text-4xl leading-[1.05] font-black tracking-tight text-balance sm:text-6xl">{guide.heading}</h1>
          <p className="max-w-[60ch] text-lg">{guide.intro}</p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Start />
            <div className="flex gap-2">
              {["Juno", "Otto", "Luna", "Koa"].map((name) => (
                <Face key={name} name={name + guide.path} className="size-11" />
              ))}
            </div>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-9 px-5 py-9 sm:px-8 sm:py-12">
        {guide.sections.map(({ heading, text }) => (
          <section key={heading} className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">{heading}</h2>
            {text.map((paragraph) => (
              <p key={paragraph} className="max-w-[65ch] leading-relaxed">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
        <section className="flex flex-col gap-5 rounded-2xl bg-paper p-5 sm:p-8">
          <h2 className="text-2xl font-bold">Questions</h2>
          {guide.questions.map(({ question, answer }) => (
            <div key={question}>
              <h3 className="font-bold">{question}</h3>
              <p className="mt-1 max-w-[65ch] leading-relaxed">{answer}</p>
            </div>
          ))}
        </section>
        <GuideLinks current={guide.path} />
      </div>
    </main>
  );
}
