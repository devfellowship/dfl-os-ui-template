import { CONNECTION_DOT, CONNECTION_LABEL } from '../../consts/connection';
import type { ConnectionState } from '../../types/dflos';
import { cn } from '../../utils/cn';

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted" title={`Bridge ${CONNECTION_LABEL[state]}`}>
      <span className={cn('size-1.5 rounded-full', CONNECTION_DOT[state])} />
      {CONNECTION_LABEL[state]}
    </span>
  );
}
