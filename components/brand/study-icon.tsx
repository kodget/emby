import { forwardRef } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

// Expose the artwork with the same props as the app's utility icons. The 1.8px
// stroke and round joins are part of the supplied symbols, even on active tabs.
function glyph(name: string): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(
    ({ size = 24, absoluteStrokeWidth: _, ...props }, ref) => (
      <svg
        ref={ref}
        viewBox="0 0 24 24"
        width={size}
        height={size}
        aria-hidden={props['aria-label'] ? undefined : true}
        focusable="false"
        {...props}
      >
        <use href={`/brand/emby-icons.svg#emby-${name}`} />
      </svg>
    ),
  );
  Icon.displayName = `Emby(${name})`;
  return Icon;
}

export const studyIcons = {
  library: glyph('class-library'),
  upload: glyph('upload'),
  slides: glyph('slides'),
  read: glyph('read'),
  search: glyph('search'),
  video: glyph('video'),
  tutor: glyph('ask-tutor'),
  flashcards: glyph('flashcards'),
  recall: glyph('recall'),
  quiz: glyph('quiz'),
  written: glyph('written-exam'),
  steeplechase: glyph('steeplechase'),
  histology: glyph('histology'),
  anatomy: glyph('anatomy'),
  battle: glyph('brain-battle'),
  class: glyph('class'),
  calendar: glyph('calendar'),
  saved: glyph('saved'),
};

export type StudyIconName = keyof typeof studyIcons;

export function StudyIcon({ name, ...props }: { name: StudyIconName } & LucideProps) {
  const Icon = studyIcons[name];
  return <Icon {...props} />;
}
