import { cn } from '@/lib/utils';

// Use one decorative sibling per cover or divider. Questions, actions and
// artwork keep their own solid surfaces, including when the layout stacks.
const patterns = {
  cover: 'Page-Turn-Ink',
  announcement: 'Index-Violet',
  practical: 'Focus-Lime',
} as const;

export function Pattern({
  purpose,
  scale = 256,
  className,
}: {
  purpose: keyof typeof patterns;
  scale?: 128 | 256 | 512;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      data-pattern={purpose}
      className={cn('pointer-events-none bg-repeat', className)}
      style={{
        backgroundImage: `url("/brand/patterns/${patterns[purpose]}.svg")`,
        backgroundSize: `${scale}px ${scale}px`,
      }}
    />
  );
}
