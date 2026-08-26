import type { ReactNode } from 'react';

interface PanelTitleProps {
  label: string;
  children?: ReactNode;
}

export function PanelTitle({ label, children }: PanelTitleProps) {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-3">
      <h2 className="text-[11px] font-medium tracking-[0.12em] text-muted uppercase">{label}</h2>
      {children}
    </header>
  );
}
