import {
  ArrowRight,
  Check,
  FileText,
  FolderTree,
  History,
  Lock,
  MessageSquareText,
  Quote,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

// A literal, because the landing page is fully prerendered and reading the
// clock during prerendering is not allowed with Cache Components enabled.
const COPYRIGHT_YEAR = 2026;

const features: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FolderTree,
    title: "Organize everything",
    text: "Upload PDF, Word, Markdown and text files. Group them into colour-coded folders, star what matters and archive the rest.",
  },
  {
    icon: Search,
    title: "Search inside your files",
    text: "Every upload is parsed to text, so search covers titles, tags and the full contents — not just filenames.",
  },
  {
    icon: Sparkles,
    title: "Summaries and insights",
    text: "Turn a long report into a clear summary, the key takeaways and a list of action items with owners and due dates.",
  },
  {
    icon: MessageSquareText,
    title: "Ask your documents",
    text: "Ask a question in plain language. Answers are drawn only from your own files and cite the pages they came from.",
  },
  {
    icon: History,
    title: "Write and revise",
    text: "A rich-text editor with autosave, an outline, word counts and version history you can roll back to.",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Every query is scoped to your account. Access tokens never touch local storage and your AI key stays on the server.",
  },
];

const steps = [
  {
    icon: Upload,
    title: "Upload or write",
    text: "Drop in a PDF, Word file or note — or start a blank document in the editor.",
  },
  {
    icon: FileText,
    title: "ParseIQ reads it",
    text: "Text, page count and metadata are extracted, indexed for search and chunked for AI retrieval.",
  },
  {
    icon: Sparkles,
    title: "Ask and act",
    text: "Summarize, pull out action items, or ask questions and get answers with citations.",
  },
];

const faqs: [string, string][] = [
  [
    "What file types can I upload?",
    "PDF, DOCX, Markdown and plain text, up to 25 MB per file. Text is extracted automatically so every file becomes searchable.",
  ],
  [
    "Where are my files stored?",
    "Originals go to object storage (Cloudflare R2 or any S3-compatible bucket), and the extracted text and metadata live in MongoDB. Nothing is written to the application server's disk.",
  ],
  [
    "Which AI model answers my questions?",
    "Google Gemini, called from the server so the API key is never exposed to the browser. Answers are built only from passages retrieved from your own documents.",
  ],
  [
    "Can other people see my documents?",
    "No. Every document, folder and comment query is scoped to the account that owns it.",
  ],
  [
    "Do I need an AI key to use ParseIQ?",
    "No. Upload, organize, search and editing all work without one. The AI features simply stay switched off until a key is configured.",
  ],
];

function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-290 px-6 py-16 sm:px-8 sm:py-20", className)}>
      {children}
    </section>
  );
}

function Heading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold text-brand">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      {text && <p className="mt-3 leading-7 text-ink-muted">{text}</p>}
    </div>
  );
}

function ProductPreview() {
  const rows = [
    { title: "Product Strategy 2026.pdf", meta: "PDF · 2.4 MB" },
    { title: "Research Paper — AI Systems.pdf", meta: "PDF · 5.1 MB" },
    { title: "Project Requirements.docx", meta: "DOCX · 184 KB" },
    { title: "System Architecture.pdf", meta: "PDF · 3.2 MB" },
  ];
  return (
    <div className="mx-auto mt-14 max-w-250 rounded-3xl border border-line bg-surface p-2 shadow-[0_30px_80px_-20px_rgb(41_37_31/0.25)] sm:p-3">
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-line bg-bg sm:grid-cols-[180px_1fr]">
        <div className="hidden border-r border-line bg-surface p-4 sm:block">
          <div className="h-6 w-24 rounded bg-muted" />
          <div className="mt-5 flex flex-col gap-2">
            {["Home", "All documents", "Favorites", "AI Assistant"].map((label, i) => (
              <div
                key={label}
                className={cn(
                  "rounded-lg px-3 py-2 text-xs",
                  i === 0 ? "bg-brand/10 font-medium text-brand-deep" : "text-ink-muted",
                )}
              >
                {label}
              </div>
            ))}
          </div>
        </div>
        <div className="p-5 text-left sm:p-6">
          <p className="text-lg font-semibold">Welcome back, Maya</p>
          <div className="mt-3 h-9 rounded-xl border border-line bg-surface px-3 text-xs leading-9 text-ink-muted">
            Search titles, content and tags…
          </div>
          <div className="mt-4 rounded-xl border border-accent/50 bg-accent-light/60 p-3 text-xs leading-5">
            <span className="font-semibold">AI summary · </span>
            Three action items in Product Strategy 2026 are due before Dec 12.
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {rows.map((row) => (
              <div key={row.title} className="rounded-xl border border-line bg-surface p-3">
                <div className="size-6 rounded-md bg-brand/15" />
                <p className="mt-2 line-clamp-2 text-[11px] font-medium leading-4">{row.title}</p>
                <p className="mt-1 font-mono text-[10px] text-ink-muted">{row.meta}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-290 items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-muted md:flex">
            <a href="#features" className="hover:text-ink">
              Features
            </a>
            <a href="#how" className="hover:text-ink">
              How it works
            </a>
            <a href="#security" className="hover:text-ink">
              Security
            </a>
            <a href="#faq" className="hover:text-ink">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2 text-sm font-medium">
            <Link
              href="/login"
              className="rounded-xl border border-line bg-surface px-4 py-2 transition-colors hover:bg-surface-2"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-brand px-4 py-2 text-white transition-colors hover:bg-brand-deep"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden px-6 pb-16 pt-16 text-center sm:px-8 sm:pt-20">
          <div
            aria-hidden
            className="absolute left-1/2 top-0 -z-10 h-120 w-225 -translate-x-1/2 rounded-full bg-accent-light/70 blur-3xl"
          />
          <Badge tone="ai" className="gap-1.5 px-3 py-1">
            <Sparkles className="size-3" />
            AI-powered document workspace
          </Badge>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Your documents. <span className="text-brand">Decoded intelligently.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-ink-muted sm:text-lg">
            One workspace to organize, search and understand everything you read. Upload a file and ParseIQ
            extracts the text, makes it searchable, and answers your questions with citations.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-deep"
            >
              Create your workspace
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-line bg-surface px-6 py-3 text-sm font-medium transition-colors hover:bg-surface-2"
            >
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-[13px] text-ink-muted">
            Free to run yourself · Bring your own Gemini and storage keys
          </p>
          <ProductPreview />
        </section>

        <Section id="features">
          <Heading
            eyebrow="Features"
            title="Everything you need to work with documents"
            text="From the first upload to the final answer, ParseIQ keeps your knowledge organized and understandable."
          />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <div key={feature.title} className="rounded-card border border-line bg-surface p-6 shadow-card">
                <span className="grid size-10 place-items-center rounded-xl bg-accent-light text-accent-ink">
                  <feature.icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-muted">{feature.text}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section className="pt-0">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <p className="text-sm font-semibold text-brand">AI summarization</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                Read less. Understand more.
              </h2>
              <p className="mt-3 leading-7 text-ink-muted">
                One click turns any document into a summary, the points that actually matter, and a list of
                commitments with their owners. Repeated requests come back from a cache, so you are not billed
                twice for the same question.
              </p>
              <ul className="mt-6 flex flex-col gap-2.5 text-sm">
                {[
                  "Summaries in seconds, even for long reports",
                  "Action items with owners and due dates",
                  "Rewrite, shorten, expand or explain any passage",
                  "A per-account daily budget keeps usage predictable",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-card border border-accent/50 bg-accent-light/60 p-6">
              <Badge tone="ai">
                <Sparkles className="mr-1 size-3" />
                AI summary
              </Badge>
              <p className="mt-3 text-sm leading-6">
                This document sets the product direction for 2026. It prioritizes three bets — intelligent
                search, collaboration and enterprise security — and defines success metrics for each.
              </p>
              <div className="mt-4 rounded-xl bg-surface p-4 text-sm">
                <p className="font-medium">Action items</p>
                <p className="mt-2 text-ink-muted">Finalize Q1 roadmap · Arjun Rao · Nov 28</p>
                <p className="mt-1 text-ink-muted">Draft pricing tiers · Maya Chen · Dec 5</p>
              </div>
            </div>
          </div>
        </Section>

        <Section className="pt-0">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div className="order-2 rounded-card border border-line bg-surface p-6 shadow-card lg:order-1">
              <div className="ml-auto w-fit rounded-2xl rounded-br-md bg-brand px-4 py-2 text-sm text-white">
                What are the key risks?
              </div>
              <div className="mt-4 rounded-xl border border-line p-4 text-sm leading-6">
                Three risks are called out: security certification could delay enterprise deals, real-time
                collaboration is not built yet, and team pricing is unvalidated.
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2.5 py-0.5">Success metrics · p.7</span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5">Rollout plan · p.11</span>
                </div>
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-sm font-semibold text-brand">Retrieval-augmented answers</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                Get answers, not search results.
              </h2>
              <p className="mt-3 leading-7 text-ink-muted">
                Each document is split into passages and embedded, so a question finds the right paragraphs
                before the model ever sees them. Answers come back grounded in your text, with the page each
                claim came from — and if the answer is not in your documents, ParseIQ says so instead of
                guessing.
              </p>
            </div>
          </div>
        </Section>

        <Section id="how" className="pt-0">
          <Heading eyebrow="How it works" title="Three steps, no setup ritual" />
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title} className="rounded-card border border-line bg-surface p-6 shadow-card">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand-deep">
                    <step.icon className="size-5" />
                  </span>
                  <span className="font-mono text-sm text-ink-muted">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="security" className="pt-0">
          <div className="rounded-3xl bg-ink px-6 py-12 text-center text-white sm:px-10 sm:py-14">
            <Lock className="mx-auto size-8 text-accent" />
            <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
              Security and privacy, built in
            </h2>
            <p className="mx-auto mt-3 max-w-xl leading-7 text-white/70">
              Access tokens live in memory only and the refresh token is an httpOnly cookie, so a cross-site
              scripting bug cannot steal your session. Every document query is filtered by owner, uploads are
              type- and size-checked, and the AI key never leaves the server.
            </p>
            <div className="mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
              {[
                ["Owner-scoped data", "No query can reach another account's documents."],
                ["No tokens in storage", "Nothing sensitive in localStorage or sessionStorage."],
                ["Rate limited", "Auth and AI endpoints are throttled per account."],
              ].map(([title, text]) => (
                <div key={title} className="rounded-xl bg-white/5 p-4">
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-1 text-[13px] leading-5 text-white/60">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </Section>

        <Section className="pt-0">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-card border border-line bg-surface p-8 shadow-card">
              <Search className="size-6 text-brand" />
              <h3 className="mt-4 text-xl font-semibold">Find it by what is inside</h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Search covers titles, tags and extracted contents, with filters for type, folder, favorites and
                archive, plus sorting by date, name or size.
              </p>
            </div>
            <div className="rounded-card border border-line bg-surface p-8 shadow-card">
              <Users className="size-6 text-brand" />
              <h3 className="mt-4 text-xl font-semibold">Notes and threads</h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Leave threaded comments with @mentions, resolve them when handled, and see who else is viewing
                a document in real time.
              </p>
            </div>
          </div>
        </Section>

        <Section id="faq" className="max-w-190 pt-0">
          <Heading eyebrow="FAQ" title="Questions, answered" />
          <div className="mt-10 flex flex-col gap-3">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group rounded-xl border border-line bg-surface px-5 py-4">
                <summary className="cursor-pointer list-none font-medium after:float-right after:ml-3 after:text-ink-muted after:content-['+'] group-open:after:content-['–']">
                  {question}
                </summary>
                <p className="mt-2 text-sm leading-6 text-ink-muted">{answer}</p>
              </details>
            ))}
          </div>
        </Section>

        <Section className="pt-0">
          <div className="flex flex-col items-center rounded-3xl border border-line bg-surface px-6 py-14 text-center shadow-card">
            <Quote className="size-7 text-accent" />
            <p className="mt-4 max-w-xl text-xl font-medium leading-8 tracking-tight">
              Stop re-reading the same forty pages. Ask, and get the answer with the page number attached.
            </p>
            <Link
              href="/register"
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-deep"
            >
              Create your workspace
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </Section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-290 flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-ink-muted sm:px-8">
          <Logo />
          <p>© {COPYRIGHT_YEAR} ParseIQ. Your documents. Decoded intelligently.</p>
          <div className="flex gap-5">
            <Link href="/login" className="hover:text-ink">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-ink">
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
}
