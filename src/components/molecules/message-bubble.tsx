import type { Message } from '../../../shared/protocol';
import { cn } from '../../utils/cn';
import { clockTime } from '../../utils/format-time';

export function MessageBubble({ message }: { message: Message }) {
  const mine = message.role === 'user';
  return (
    <div className={cn('flex w-full', mine ? 'justify-end' : 'justify-start')}>
      <div className={cn('max-w-[46rem] min-w-0', mine && 'flex flex-col items-end')}>
        <div
          className={cn(
            'rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words',
            mine && 'bg-raised text-ink',
            !mine && !message.error && 'bg-panel text-ink ring-1 ring-line',
            message.error && 'bg-danger/10 text-danger ring-1 ring-danger/30',
          )}
        >
          {message.text}
        </div>
        <span className="mt-1 px-1 text-[10.5px] text-muted/60">{clockTime(message.at)}</span>
      </div>
    </div>
  );
}
