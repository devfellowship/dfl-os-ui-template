import { useTerminal } from '../../hooks/use-terminal';
import type { Dflos } from '../../types/dflos';
import { cn } from '../../utils/cn';
import { PanelTitle } from '../atoms/panel-title';

export function TerminalPanel({ dflos }: { dflos: Dflos }) {
  const available = dflos.terminal?.enabled === true;
  const { containerRef, status } = useTerminal(dflos, available);

  return (
    <section className="flex h-full w-[28rem] shrink-0 flex-col border-l border-line bg-panel">
      <PanelTitle label="Terminal">
        <span className="text-[11px] text-muted">{available ? status : 'unavailable'}</span>
      </PanelTitle>
      <div className="relative min-h-0 flex-1 p-2">
        <div ref={containerRef} className={cn('h-full w-full', !available && 'hidden')} />
        {!available && (
          <p className="px-2 py-6 text-[12px] leading-relaxed text-muted/70">
            {dflos.terminal?.reason ?? 'Waiting for the bridge…'}
          </p>
        )}
      </div>
    </section>
  );
}
