'use client';

import { EmbyLogo } from '@/components/brand/emby-logo';
import { useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowDown, ArrowRight, ArrowUpRight, Check, Menu, Plus, X } from 'lucide-react';
import { Pattern } from '@/components/brand/pattern';
import { StudyIcon, studyIcons } from '@/components/brand/study-icon';
import { MONTHLY_PRICE_LABEL, YEARLY_PRICE_LABEL, formatNaira, yearlySavings } from '@/lib/pricing';
import { HeroStudyCanvas, PracticePreview, RecallCard, TutorPreview } from './study-preview';
import { cn } from '@/lib/utils';

const sections = [
  { label: 'The experience', href: '#features' },
  { label: 'AI study partner', href: '#reader' },
  { label: 'Practice', href: '#practice' },
  { label: 'Pricing', href: '#pricing' },
];
function Label({
  number,
  children,
  light = false,
}: {
  number: string;
  children: React.ReactNode;
  light?: boolean;
}) {
  return (
    <p className={cn('studio-section-label', light && 'text-white/80')}>
      <span className={cn('studio-section-number', light && 'border-white/25')}>{number}</span>
      {children}
    </p>
  );
}
function PrimaryLink({
  children = 'Start studying free',
  href = '/signup',
  light = false,
}: {
  children?: React.ReactNode;
  href?: string;
  light?: boolean;
}) {
  return (
    <Link href={href} className={cn('studio-primary-link group', light && 'studio-primary-link-light')}>
      {children}
      <span>
        <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none" />
      </span>
    </Link>
  );
}

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="studio-nav"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          setOpen(false);
          menu.current?.focus();
        }
      }}
    >
      <nav
        aria-label="Main navigation"
        className="studio-container relative flex h-20 items-center justify-between gap-3"
      >
        <Link href="/" aria-label="Emby home" className="flex min-h-11 items-center gap-2.5">
          <EmbyLogo className="w-24 sm:w-[120px]" />
          <span className="ml-2 hidden border-l border-border pl-3 text-[10px] uppercase leading-4 tracking-[.16em] text-muted-foreground xl:block">
            A little clarity.
            <br />
            Every day.
          </span>
        </Link>
        <div className="hidden items-center gap-7 lg:flex">
          {sections.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="flex min-h-11 items-center text-sm font-medium text-foreground transition-colors hover:text-primary"
            >
              {item.label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-1 sm:gap-3">
          <Link
            href="/signin"
            className="inline-flex min-h-11 items-center px-3 text-sm font-bold hover:text-primary"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="hidden min-h-11 items-center gap-2 rounded-full min-[400px]:inline-flex bg-primary px-5 text-sm font-bold text-white transition-colors hover:bg-foreground"
          >
            Get started <ArrowUpRight className="hidden size-3.5 sm:block" />
          </Link>
          <button
            ref={menu}
            type="button"
            aria-label={open ? 'Close navigation' : 'Open navigation'}
            aria-expanded={open}
            aria-controls="landing-menu"
            onClick={() => setOpen((value) => !value)}
            className="flex size-11 items-center justify-center rounded-full border border-border lg:hidden"
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
        {open && (
          <div
            id="landing-menu"
            className="absolute inset-x-4 top-full max-h-[calc(100dvh-88px)] overflow-y-auto rounded-2xl border border-border bg-card p-3 shadow-xl lg:hidden"
          >
            {sections.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center justify-between rounded-xl px-4 text-sm hover:bg-muted"
              >
                {item.label}
                <ArrowUpRight className="size-4 text-primary" />
              </a>
            ))}
          </div>
        )}
      </nav>
    </header>
  );
}

export function LandingHero() {
  return (
    <section className="studio-hero">
      <div className="studio-container hero-layout">
        <div className="relative z-10">
          <p className="studio-eyebrow flex items-center gap-3 text-primary">
            <span className="brand-dash" aria-hidden="true" />
            For medical students
          </p>
          <h1 className="studio-hero-title mt-7">
            Big lectures.
            <br />
            <span className="font-editorial font-normal italic text-primary">Clearer thinking.</span>
          </h1>
          <p className="mt-7 max-w-[27rem] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            Read your class slides, ask the AI tutor about the part you missed, then turn the lecture into
            flashcards and quizzes.
          </p>
          <div className="hero-actions mt-8 flex flex-wrap items-center gap-x-5 gap-y-2">
            <PrimaryLink />
            <a
              href="#how-it-works"
              className="inline-flex min-h-12 items-center gap-2 px-1 text-sm font-medium"
            >
              How it works <ArrowDown className="size-4" />
            </a>
          </div>
          <div className="mt-7 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex -space-x-1" aria-hidden="true">
              {[studyIcons.read, studyIcons.tutor, studyIcons.flashcards].map((Icon, index) => (
                <span
                  key={index}
                  className="flex size-8 items-center justify-center rounded-full border-2 border-background bg-lilac text-primary"
                >
                  <Icon className="size-4" />
                </span>
              ))}
            </span>
            <span className="text-balance">A free place to start. A whole class to learn with.</span>
          </div>
        </div>
        <HeroStudyCanvas />
      </div>
      <div className="studio-container">
        <ul className="tool-strip">
          {(
            [
              ['library', 'Class library'],
              ['tutor', 'AI tutor'],
              ['flashcards', 'Flashcards'],
              ['quiz', 'Quizzes'],
              ['recall', 'Integrated cases'],
              ['histology', 'Practicals'],
            ] as const
          ).map(([name, label]) => (
            <li key={name}>
              <StudyIcon name={name} className="text-primary" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function LandingFeatures() {
  return (
    <section id="features" className="studio-section studio-container">
      <Label number="01">Make room for learning</Label>
      <div className="mt-8 grid gap-5 md:grid-cols-[1.2fr_1fr] md:items-end">
        <h2 className="studio-heading">
          A home for your
          <br />
          <span className="font-editorial font-normal italic">“oh, now I get it.”</span>
        </h2>
        <p className="max-w-sm text-base leading-7 text-muted-foreground md:justify-self-end">
          The file in one app. The explanation in another. Let’s bring your study day back together.
        </p>
      </div>
      <div className="mt-10 grid gap-4 lg:grid-cols-12">
        <article className="overflow-hidden rounded-[24px] bg-foreground text-white lg:col-span-7">
          <Image
            width={1536}
            height={1024}
            src="/landing/Shared-slide.webp"
            alt="Two classmates reading the same slide on a laptop"
            sizes="(max-width: 1023px) 94vw, 672px"
            className="aspect-[2/1] w-full object-cover object-center"
          />
          <div className="p-6 sm:p-8">
            <p className="studio-eyebrow flex items-center gap-3 text-highlight">
              <StudyIcon name="library" />
              Your class library
            </p>
            <h3 className="mt-5 text-3xl">Everything has a place. Finally.</h3>
            <p className="mt-3 text-white/80">
              Open Anatomy, Physiology or Biochemistry to find the slides and resources your class shared.
            </p>
          </div>
        </article>
        <article className="flex flex-col justify-between gap-6 rounded-[24px] bg-lilac p-6 sm:p-8 lg:col-span-5">
          <div>
            <h3 className="text-3xl">Turn understanding into recall.</h3>
            <p className="mt-3">Make flashcards from your material. Revisit them with spaced repetition.</p>
          </div>
          <div className="rounded-2xl bg-white p-5 sm:p-7">
            <RecallCard />
          </div>
        </article>
        <article className="rounded-[24px] border border-border bg-white p-6 sm:p-8 lg:col-span-5">
          <StudyIcon name="search" className="text-primary" />
          <h3 className="mt-5 text-3xl">Find the bit you need.</h3>
          <p className="mt-3 text-muted-foreground">
            Search across slide text, topics, questions, cards and class updates.
          </p>
          <div className="mt-6 rounded-2xl bg-background p-5">
            <p className="studio-eyebrow text-muted-foreground">Example search</p>
            <p className="mt-3 flex items-center gap-2 font-bold">
              <StudyIcon name="search" size={20} />
              brachial plexus
            </p>
            <p className="mt-4 flex items-center gap-2 border-t border-border pt-4 text-sm text-primary">
              <StudyIcon name="slides" size={20} />
              Upper limb lecture · Page 4
            </p>
          </div>
        </article>
        <article className="flex flex-col overflow-hidden rounded-[24px] bg-primary text-white lg:col-span-7">
          <div className="flex-1 p-6 sm:p-8">
            <p className="studio-eyebrow flex items-center gap-3">
              <StudyIcon name="class" />
              Your class
            </p>
            <h3 className="mt-5 text-3xl">
              On the same page.
              <br />
              Even between lectures.
            </h3>
            <p className="mt-3 max-w-lg">Keep announcements, exam dates and shared materials together.</p>
            <p className="mt-6 flex items-center gap-3 text-sm font-bold text-highlight">
              <StudyIcon name="calendar" size={20} />
              Sample notice · New lecture notes are ready.
            </p>
          </div>
          <Pattern purpose="announcement" className="h-20 sm:h-24" />
        </article>
      </div>
      <div id="how-it-works" className="mt-16 grid border-y border-foreground/15 py-7 md:grid-cols-3">
        {[
          ['01', 'Find your people.', 'Join with your class code and open the materials your class shares.'],
          [
            '02',
            'Follow your curiosity.',
            'Read a slide, find a concept, ask a question. Stay with it until it makes sense.',
          ],
          [
            '03',
            'Make a little progress.',
            'Review a card. Try a question. Build a routine you can come back to.',
          ],
        ].map(([number, title, body]) => (
          <div key={number} className="flex gap-4 py-4 md:px-6 first:md:pl-0 md:border-r last:border-0">
            <span className="font-editorial text-4xl italic text-primary">{number}</span>
            <div>
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="mt-2 max-w-xs text-xs leading-6 text-muted-foreground">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function LandingReaderDemo() {
  return (
    <section id="reader" className="studio-ink-section overflow-hidden">
      <div className="studio-container studio-section grid items-center gap-12 lg:grid-cols-2 lg:gap-24">
        <div>
          <Label number="02" light>
            Understanding lives in the details
          </Label>
          <h2 className="studio-heading mt-9 text-white">
            Keep the page.
            <br />
            <span className="font-editorial font-normal italic text-lilac">Find the meaning.</span>
          </h2>
          <p className="mt-6 max-w-md text-base leading-8 text-white/80">
            When a slide leaves you with more questions, stay curious. Your AI tutor sits beside the material,
            so the conversation stays connected to what you’re learning.
          </p>
          <ul className="mt-7 space-y-4">
            {[
              'Ask about the material your class uploaded.',
              'Explore related videos and textbook suggestions.',
              'Move from an explanation into revision and practice.',
            ].map((text) => (
              <li key={text} className="flex items-start gap-3 text-sm text-white/80">
                <Check className="mt-0.5 size-4 shrink-0 text-highlight" />
                {text}
              </li>
            ))}
          </ul>
          <div className="mt-9">
            <PrimaryLink light>Meet your study partner</PrimaryLink>
          </div>
          <p className="mt-4 text-xs text-white/75">AI features use your plan allowance or credits.</p>
        </div>
        <div className="relative">
          <div className="mb-4 flex items-center gap-3 text-xs text-white/60">
            <span className="h-px flex-1 bg-white/20" />
            Try a sample conversation <ArrowDown className="size-4" />
          </div>
          <TutorPreview />
          <span
            aria-hidden="true"
            className="absolute -bottom-8 right-0 hidden rotate-[-5deg] font-editorial text-2xl italic text-highlight sm:block"
          >
            the question is a good place to start.
          </span>
        </div>
      </div>
    </section>
  );
}

export function LandingSteeplechase() {
  return (
    <section id="practice" className="studio-section studio-container">
      <Label number="03">A little practice goes a long way</Label>
      <div className="mt-8 grid items-center gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
        <div>
          <h2 className="studio-heading">
            Give your knowledge
            <br />
            <span className="font-editorial font-normal italic">some room to grow.</span>
          </h2>
          <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground">
            Knowing it on the page is one thing. Bringing it back when you need it takes practice.
          </p>
          <div className="mt-8 space-y-5">
            {[
              {
                icon: studyIcons.written,
                title: 'Questions that meet your moment',
                text: 'MCQs, written questions and mock exams, with room to review your answers.',
              },
              {
                icon: studyIcons.histology,
                title: 'Practice for your stage',
                text: 'Try Steeplechase and Histology in BMS, then connect findings across disciplines in Path & Pharm.',
              },
              {
                icon: studyIcons.battle,
                title: 'A challenge is better together',
                text: 'Bring your class into a Brain Battle and learn as you play.',
              },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card">
                  <Icon className="size-6 text-primary" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">{title}</h3>
                  <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">{text}</p>
                </div>
              </div>
            ))}
          </div>
          <Link
            href="/signup"
            className="mt-7 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
          >
            Find your practice rhythm <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="studio-practice-frame">
          <div className="flex items-stretch overflow-hidden rounded-2xl bg-highlight">
            <p className="flex flex-1 items-center px-5 py-4 text-xl font-bold">Practice round</p>
            <Pattern purpose="practical" className="min-h-24 w-2/5 sm:min-h-32" />
          </div>
          <PracticePreview />
          <div className="mt-5 flex items-center justify-between px-2 text-[11px] text-muted-foreground">
            <span>Try. Learn. Try again.</span>
            <span>No marks. Just a preview.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

const freePerks = [
  'Your class slides and materials',
  'Spaced-repetition flashcards',
  '10 MCQs per quiz',
  'BMS · 5 Steeplechase and 5 Histology rounds per month',
  'A monthly allowance of AI credits',
  'Read community questions and answers',
];
const proPerks = [
  'Everything in Free',
  'BMS · Unlimited Steeplechase and Histology rounds',
  'The full question bank, up to 100 per quiz',
  'AI feedback on theory answers',
  'A larger monthly AI credit allowance',
  'Weak-area insights and community posting',
];
export function LandingPricing() {
  const [yearly, setYearly] = useState(false);
  return (
    <section id="pricing" className="border-y border-foreground/10 bg-lilac">
      <div className="studio-section studio-container">
        <Label number="04">Find your kind of study space</Label>
        <div className="mt-8 flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
          <div>
            <h2 className="studio-heading">
              Start where you are.
              <br />
              <span className="font-editorial font-normal italic">Grow when you’re ready.</span>
            </h2>
            <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground">
              Build a routine for free. Choose Pro when you want more practice, more feedback and more space
              for questions.
            </p>
          </div>
          <div
            role="group"
            aria-label="Billing frequency"
            className="inline-flex w-fit rounded-full border border-foreground/15 bg-white p-1"
          >
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={yearly === value}
                onClick={() => setYearly(value)}
                className={cn(
                  'min-h-11 rounded-full px-5 text-sm font-bold transition-colors',
                  yearly === value ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {value ? 'Yearly' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <article className="flex flex-col rounded-[24px] border border-foreground/10 bg-white p-7 sm:p-9">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Free</p>
              <span className="studio-example">A good beginning</span>
            </div>
            <p className="mt-6 font-display font-bold text-5xl sm:text-6xl">
              ₦0<span className="ml-2 font-sans text-xs text-muted-foreground">/ month</span>
            </p>
            <p className="mt-3 text-sm text-muted-foreground">Get to know your study space.</p>
            <ul className="my-8 space-y-3 border-t border-border pt-7">
              {freePerks.map((text) => (
                <li key={text} className="flex gap-3 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  {text}
                </li>
              ))}
            </ul>
            <Link
              href="/signup"
              className="mt-auto flex min-h-12 items-center justify-between rounded-full border border-foreground/20 px-5 text-sm font-semibold transition-colors hover:bg-white"
            >
              Start free <ArrowUpRight className="size-4" />
            </Link>
          </article>
          <article className="relative flex flex-col overflow-hidden rounded-[24px] bg-primary p-7 text-white sm:p-9">
            <div className="relative flex items-center justify-between">
              <p className="text-sm font-semibold">Pro</p>
              <span className="rounded-full bg-highlight px-3 py-1.5 text-[10px] font-semibold text-foreground">
                More room to practise
              </span>
            </div>
            <p className="relative mt-6 font-display font-bold text-5xl sm:text-6xl">
              {yearly ? YEARLY_PRICE_LABEL : MONTHLY_PRICE_LABEL}
              <span className="ml-2 font-sans text-xs text-white">/ {yearly ? 'year' : 'month'}</span>
            </p>
            <p className="mt-3 text-sm text-white">
              {yearly
                ? `Save ${formatNaira(yearlySavings())} over monthly billing.`
                : 'For the questions you want to go deeper into.'}
            </p>
            <ul className="relative my-8 space-y-3 border-t border-white/20 pt-7">
              {proPerks.map((text) => (
                <li key={text} className="flex gap-3 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-highlight" />
                  {text}
                </li>
              ))}
            </ul>
            <Link
              href="/signup"
              className="mt-auto flex min-h-12 items-center justify-between rounded-full bg-highlight px-5 text-sm font-semibold text-foreground transition-colors hover:bg-white"
            >
              Get started with Emby <ArrowUpRight className="size-4" />
            </Link>
          </article>
        </div>
        <p className="mt-6 text-center text-sm leading-6 text-muted-foreground">
          Need extra AI help? Add credits without changing your plan. Review feature access and billing in
          your account before paying.
        </p>
      </div>
    </section>
  );
}

const faqs = [
  [
    'How do I find my class?',
    'Create an account and use the class code shared by your class head. Your class materials, announcements and classmates will be together in your workspace.',
  ],
  [
    'Can I study from my own lecture slides?',
    'Class heads and authorised uploaders can add PDF, PowerPoint and Word documents. Once the pages are ready, classmates can read them; AI preparation runs separately for the study tools.',
  ],
  [
    'Do I need Pro to get started?',
    'No. You can start with a free account and the included study features. Pro and additional AI credits are optional. The pricing above explains the main differences.',
  ],
  [
    'Does the AI replace my course material?',
    'Your course material remains the starting point. Use the tutor to explore explanations and ask questions, and check important details against your slides and course references.',
  ],
];
export function LandingFooter() {
  return (
    <>
      <section
        id="questions"
        className="studio-section studio-container grid gap-10 lg:grid-cols-[.8fr_1.2fr]"
      >
        <div>
          <Label number="05">A few things you might be wondering</Label>
          <h2 className="studio-heading mt-8">
            Good questions.
            <br />
            <span className="font-editorial font-normal italic">Clear answers.</span>
          </h2>
        </div>
        <div>
          {faqs.map(([question, answer]) => (
            <details key={question} className="group border-b border-foreground/15 py-2">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-5 py-4 text-base font-bold [&::-webkit-details-marker]:hidden">
                {question}
                <Plus className="size-4 shrink-0 text-primary transition-transform group-open:rotate-45 motion-reduce:transition-none" />
              </summary>
              <p className="max-w-xl pb-5 pr-7 text-base leading-7 text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="studio-ink-section overflow-hidden">
        <div className="studio-container pt-16 sm:pt-24">
          <div className="grid items-end gap-8 border-b border-white/20 pb-12 md:grid-cols-[1fr_auto]">
            <div>
              <p className="studio-eyebrow text-highlight">One page is a good place to start.</p>
              <h2 className="mt-5 font-display text-5xl font-bold leading-[1.06] text-white sm:text-7xl">
                Here’s to your next
                <br />
                <em className="font-editorial text-lilac">“I’ve got this.”</em>
              </h2>
            </div>
            <div>
              <PrimaryLink light />
              <p className="mt-4 text-xs text-white/75">Your next chapter starts here.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-5 py-7 text-xs text-white/60">
            <span>A little clarity. Every day.</span>
            <div className="flex gap-6">
              <a href="#questions" className="flex min-h-11 items-center hover:text-white">
                Questions
              </a>
              <a href="#pricing" className="flex min-h-11 items-center hover:text-white">
                Pricing
              </a>
              <Link href="/signin" className="flex min-h-11 items-center hover:text-white">
                Sign in
              </Link>
            </div>
          </div>
          <div className="flex items-end justify-between gap-3">
            <EmbyLogo variant="reverse" className="my-10 w-1/2 max-w-lg" />
            <p className="pb-8 text-xs text-white/75">© {new Date().getFullYear()} Emby</p>
          </div>
        </div>
      </footer>
    </>
  );
}
