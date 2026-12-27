'use client';

import { useState, type KeyboardEvent } from 'react';
import Image from 'next/image';
import { ArrowRight, Check, CornerDownLeft, Eye, RotateCcw } from 'lucide-react';
import { StudyIcon, studyIcons } from '@/components/brand/study-icon';
import { Pattern } from '@/components/brand/pattern';
import { cn } from '@/lib/utils';

const modes = [
  { key: 'read', label: 'Read', icon: studyIcons.read },
  { key: 'ask', label: 'Ask', icon: studyIcons.tutor },
  { key: 'recall', label: 'Recall', icon: studyIcons.recall },
] as const;

function CoverQuestion() {
  const [shown, setShown] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2 text-xs font-bold text-primary">
        <StudyIcon name="anatomy" size={20} /> Anatomy <span aria-hidden="true">/</span> Upper limb
        <span className="ml-auto font-normal tabular-nums text-muted-foreground">04 / 12</span>
      </div>
      <h3 className="mt-4 text-balance text-[clamp(1.35rem,2vw,1.75rem)] leading-tight">
        Which forearm bone sits on the thumb side?
      </h3>
      <div className="mt-5 flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          className="cover-button"
          onClick={() => setShown(!shown)}
          aria-expanded={shown}
          aria-controls="forearm-answer"
          aria-label={shown ? 'Radius. Cover answer' : 'Reveal answer'}
        >
          <span className={cn('cover-strip', shown && 'answer-strip')}>
            {!shown && (
              <>
                <Eye size={18} /> Reveal answer
              </>
            )}
            <span id="forearm-answer" aria-live="polite" className={shown ? undefined : 'sr-only'}>
              {shown && 'Radius'}
            </span>
            {shown && <RotateCcw size={18} aria-hidden="true" />}
          </span>
        </button>
        <a
          className="inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4"
          href="https://openstax.org/books/anatomy-and-physiology/pages/8-2-bones-of-the-upper-limb"
          aria-label="Source: OpenStax Anatomy and Physiology, section 8.2 (opens in a new tab)"
          target="_blank"
          rel="noopener noreferrer"
        >
          Source
        </a>
      </div>
    </>
  );
}

export function HeroStudyCanvas() {
  const [mode, setMode] = useState<(typeof modes)[number]['key']>('read');

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % modes.length;
        break;
      case 'ArrowLeft':
        next = (index + modes.length - 1) % modes.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = modes.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setMode(modes[next].key);
    document.getElementById(`preview-tab-${modes[next].key}`)?.focus();
  }

  return (
    <section className="hero-canvas" aria-label="Interactive example of the Emby workspace">
      <div className="hero-cover">
        <Pattern purpose="cover" className="bg-foreground" />
        <Image
          src="/landing/After-the-lecture.webp"
          width={1536}
          height={1024}
          alt="A medical student revising with a classmate in a lecture hall"
          sizes="(max-width: 640px) 66vw, (max-width: 980px) 420px, 390px"
          loading="eager"
          fetchPriority="high"
          className="h-full w-full object-cover object-[66%_40%]"
        />
      </div>
      <div className="hero-paper">
        <div
          role="tablist"
          aria-label="Explore the study workspace"
          className="grid grid-cols-3 gap-1 rounded-2xl bg-background p-1"
        >
          {modes.map(({ key, label, icon: Icon }, index) => (
            <button
              key={key}
              id={`preview-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={mode === key}
              aria-controls={`preview-panel-${key}`}
              onClick={() => setMode(key)}
              onKeyDown={(event) => moveTab(event, index)}
              tabIndex={mode === key ? 0 : -1}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1 rounded-xl text-sm transition-colors sm:gap-2',
                mode === key ? 'bg-lilac font-bold text-primary' : 'text-muted-foreground hover:bg-white',
              )}
            >
              <Icon className="size-4 sm:size-5" />
              {label}
            </button>
          ))}
        </div>
        {modes.map(({ key }) => (
          <div
            role="tabpanel"
            key={key}
            hidden={mode !== key}
            tabIndex={0}
            id={`preview-panel-${key}`}
            aria-labelledby={`preview-tab-${key}`}
            className="mt-5 min-h-40"
          >
            {mode === key && key === 'read' && <CoverQuestion />}
            {mode === key && key === 'ask' && (
              <>
                <h3 className="text-lg">How should I break down this slide?</h3>
                <p className="mt-3 text-pretty leading-6 text-muted-foreground">
                  Find the two forearm bones on your slide. Follow each one from elbow to wrist. Cover the
                  labels and try naming both.
                </p>
                <p className="mt-3 text-xs font-bold text-primary">Sample tutor reply</p>
              </>
            )}
            {mode === key && key === 'recall' && <RecallCard compact />}
          </div>
        ))}
      </div>
    </section>
  );
}

export function RecallCard({ compact = false }: { compact?: boolean }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className="flex flex-col">
      <div className="studio-eyebrow flex items-center gap-2 text-primary">
        <StudyIcon name="flashcards" size={20} />
        Study strategy
      </div>
      <h3 className={cn('my-4 leading-tight', compact ? 'text-2xl' : 'text-3xl')}>What is active recall?</h3>
      <button
        type="button"
        aria-label={flipped ? 'Show flashcard question' : 'Reveal flashcard answer'}
        aria-expanded={flipped}
        onClick={() => setFlipped((value) => !value)}
        className="flex min-h-11 w-fit items-center gap-2 rounded-full bg-foreground px-5 text-sm font-bold text-white hover:bg-primary"
      >
        <RotateCcw size={16} />
        {flipped ? 'Cover the answer' : 'Turn the flashcard over'}
      </button>
      <div aria-live="polite">
        {flipped && <p className="mt-4 text-base">Retrieving an answer before looking at your notes.</p>}
      </div>
    </div>
  );
}

const prompts = [
  {
    label: 'Break it down',
    answer:
      'Take one concept at a time. Identify the key terms, describe the relationships, then explain the slide in your own words.',
  },
  {
    label: 'Help me revise',
    answer:
      'Read the slide once, close it, and write down the main ideas you remember. Reopen it to find the gaps and turn those gaps into flashcards.',
  },
  {
    label: 'Quiz me',
    answer: 'How would you explain the central idea of this slide to a classmate without using your notes?',
  },
];
export function TutorPreview() {
  const [prompt, setPrompt] = useState(0);
  return (
    <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white text-foreground shadow-2xl">
      <div className="flex items-center gap-3 border-b border-border p-5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10">
          <StudyIcon name="tutor" className="size-5 text-primary" />
        </span>
        <div>
          <p className="text-sm font-semibold">Your AI tutor</p>
          <p className="text-xs text-muted-foreground">A conversation, in context.</p>
        </div>
        <span className="studio-example ml-auto">Preview</span>
      </div>
      <div className="p-5 sm:p-7">
        <div className="ml-8 rounded-2xl rounded-br-sm bg-lilac px-4 py-3 text-sm">
          {prompts[prompt].label}.
        </div>
        <div className="mt-6 flex gap-3">
          <StudyIcon name="tutor" className="mt-1 size-4 shrink-0 text-primary" />
          <p className="min-h-[120px] text-base leading-7" aria-live="polite">
            {prompts[prompt].answer}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Try a sample tutor prompt">
          {prompts.map((item, index) => (
            <button
              type="button"
              key={item.label}
              onClick={() => setPrompt(index)}
              aria-pressed={index === prompt}
              className={cn(
                'min-h-11 rounded-full border px-3 text-xs transition-colors',
                index === prompt
                  ? 'border-primary bg-primary text-white'
                  : 'border-border hover:border-primary',
              )}
            >
              {item.label}
              <CornerDownLeft className="ml-2 inline size-3" />
            </button>
          ))}
        </div>
        <p className="mt-5 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
          These are sample replies. In your workspace, the tutor works with your uploaded slides.
        </p>
      </div>
    </div>
  );
}

export function PracticePreview() {
  const [answer, setAnswer] = useState<number | null>(null);
  const options = [
    'Rereading the same paragraph',
    'Recalling an answer before checking notes',
    'Highlighting every sentence',
  ];
  return (
    <div className="rounded-[24px] border border-foreground/10 bg-white p-5 sm:p-7">
      <div className="flex items-center justify-between">
        <span className="studio-eyebrow">A tiny practice round</span>
        <span className="studio-example">Sample MCQ</span>
      </div>
      <h3 className="mt-6 max-w-sm font-display text-3xl leading-tight">Which approach is active recall?</h3>
      <div className="mt-6 space-y-2">
        {options.map((text, index) => (
          <button
            type="button"
            key={text}
            onClick={() => setAnswer(index)}
            aria-pressed={answer === index}
            className={cn(
              'flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors',
              answer === index
                ? index === 1
                  ? 'border-mastery bg-highlight'
                  : 'border-destructive bg-destructive/5'
                : 'border-border hover:border-primary hover:bg-primary/5',
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/5 text-xs font-semibold">
              {String.fromCharCode(65 + index)}
            </span>
            {text}
            {answer === index && index === 1 && <Check className="ml-auto size-4 shrink-0" />}
          </button>
        ))}
      </div>
      <div className="mt-5 min-h-14 text-sm leading-relaxed" aria-live="polite">
        {answer === null ? (
          <p className="text-muted-foreground">Pick an answer. See what happens.</p>
        ) : (
          <>
            <p className="font-semibold">{answer === 1 ? 'That’s the idea.' : 'Try another option.'}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Active recall asks you to retrieve information from memory.
            </p>
          </>
        )}
      </div>
      {answer !== null && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-primary"
          onClick={() => setAnswer(null)}
        >
          Try again <ArrowRight className="size-3.5" />
        </button>
      )}
    </div>
  );
}
