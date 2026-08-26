import { Suspense } from 'react';
import { useDflos } from '../../hooks/use-dflos';
import { ChatPanel } from '../organisms/chat-panel';
import { SessionsPanel } from '../organisms/sessions-panel';
import { TerminalPanelAsync } from '../organisms/terminal-panel-async';

export function Workspace() {
  const dflos = useDflos();

  return (
    <div className="flex h-full w-full overflow-hidden">
      <SessionsPanel dflos={dflos} />
      <ChatPanel dflos={dflos} />
      <Suspense fallback={<div className="w-[28rem] shrink-0 border-l border-line bg-panel" />}>
        <TerminalPanelAsync dflos={dflos} />
      </Suspense>
    </div>
  );
}
