import { Trash2 } from 'lucide-react';
import type { SessionSummary } from '../../../shared/protocol';
import { cn } from '../../utils/cn';
import { relativeTime } from '../../utils/format-time';
import { IconButton } from '../atoms/icon-button';

interface SessionItemProps {
  session: SessionSummary;
  active: boolean;
  onOpen(id: string): void;
  onDelete(id: string): void;
}

export function SessionItem({ session, active, onOpen, onDelete }: SessionItemProps) {
  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-lg pr-1 transition-colors',
        active ? 'bg-accent-soft' : 'hover:bg-raised',
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(session.id)}
        className="min-w-0 flex-1 px-2.5 py-2 text-left"
      >
        <span className={cn('block truncate text-[13px]', active ? 'text-ink' : 'text-muted')}>
          {session.title}
        </span>
        <span className="mt-0.5 block text-[11px] text-muted/70">
          {relativeTime(session.updatedAt)} · {session.messageCount} msg
        </span>
      </button>
      <IconButton
        label="Delete session"
        danger
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => onDelete(session.id)}
      >
        <Trash2 className="size-3.5" />
      </IconButton>
    </div>
  );
}
