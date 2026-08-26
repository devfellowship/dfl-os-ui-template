import { Plus } from 'lucide-react';
import type { Dflos } from '../../types/dflos';
import { IconButton } from '../atoms/icon-button';
import { PanelTitle } from '../atoms/panel-title';
import { SessionItem } from '../molecules/session-item';

export function SessionsPanel({ dflos }: { dflos: Dflos }) {
  const { sessions, activeId, createSession, openSession, deleteSession, connection } = dflos;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-line bg-panel">
      <PanelTitle label="Sessions">
        <IconButton label="New session" onClick={createSession} disabled={connection !== 'open'}>
          <Plus className="size-4" />
        </IconButton>
      </PanelTitle>

      <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {sessions.length === 0 && (
          <p className="px-2 py-6 text-center text-[12px] text-muted/70">
            No sessions yet. Start one to talk to the harness.
          </p>
        )}
        {sessions.map((session) => (
          <SessionItem
            key={session.id}
            session={session}
            active={session.id === activeId}
            onOpen={openSession}
            onDelete={deleteSession}
          />
        ))}
      </div>
    </aside>
  );
}
