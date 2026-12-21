import { h } from '@/ui/react';

export interface TextProps {
  readonly children: string;
}

export function EmptyState({ children }: TextProps): JSX.Element {
  return (
    <p
      className="text-sm text-muted-foreground"
      style={{ margin: 0 }}
    >
      {children}
    </p>
  );
}

export function Note({ children }: TextProps): JSX.Element {
  return (
    <p
      className="text-xs text-muted-foreground"
      style={{ margin: 0 }}
    >
      {children}
    </p>
  );
}

export function SectionHeading({ children }: TextProps): JSX.Element {
  return (
    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </div>
  );
}
