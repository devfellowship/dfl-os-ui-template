import { ArrowUp } from 'lucide-react';
import { useComposer } from '../../hooks/use-composer';
import { cn } from '../../utils/cn';

interface ComposerProps {
  disabled: boolean;
  placeholder: string;
  onSubmit(text: string): void;
}

export function Composer({ disabled, placeholder, onSubmit }: ComposerProps) {
  const { text, setText, inputRef, submit, onKeyDown, canSend } = useComposer(onSubmit, disabled);

  return (
    <div className="border-t border-line bg-surface px-4 py-3">
      <div className="mx-auto flex max-w-4xl items-end gap-2 rounded-xl bg-panel p-2 ring-1 ring-line focus-within:ring-accent/60">
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13.5px] text-ink placeholder:text-muted/60 focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send message"
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-lg transition-colors',
            canSend ? 'bg-accent text-surface hover:brightness-110' : 'bg-raised text-muted/50',
          )}
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
    </div>
  );
}
