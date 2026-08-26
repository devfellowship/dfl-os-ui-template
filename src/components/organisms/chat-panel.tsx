import { useAutoscroll } from '../../hooks/use-autoscroll';
import type { Dflos } from '../../types/dflos';
import { ConnectionBadge } from '../atoms/connection-badge';
import { PanelTitle } from '../atoms/panel-title';
import { ThinkingIndicator } from '../atoms/thinking-indicator';
import { Composer } from '../molecules/composer';
import { MessageBubble } from '../molecules/message-bubble';

export function ChatPanel({ dflos }: { dflos: Dflos }) {
  const { messages, pending, error, harness, connection, activeId, send } = dflos;
  const scrollRef = useAutoscroll(messages.length + (pending ? 1 : 0));

  const missingHarness = harness !== null && harness.cmd === null;
  const blocked = connection !== 'open' || !activeId || pending || missingHarness;

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col bg-surface">
      <PanelTitle label={harness?.driver ? `Chat · ${harness.driver}` : 'Chat'}>
        <ConnectionBadge state={connection} />
      </PanelTitle>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          {missingHarness && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger ring-1 ring-danger/30">
              No DFLOS harness driver found. Install one via dfl-os-installer, or point
              DFLOS_HARNESS_CMD at the driver you want this bridge to run.
            </p>
          )}
          {!missingHarness && messages.length === 0 && !pending && (
            <p className="py-16 text-center text-[13px] text-muted/70">
              Send a message to start the conversation.
            </p>
          )}
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
          {pending && <ThinkingIndicator driver={harness?.driver ?? null} />}
          {error && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger ring-1 ring-danger/30">
              {error}
            </p>
          )}
        </div>
      </div>

      <Composer
        disabled={blocked}
        placeholder={activeId ? 'Message the harness…' : 'Create a session to begin'}
        onSubmit={send}
      />
    </section>
  );
}
