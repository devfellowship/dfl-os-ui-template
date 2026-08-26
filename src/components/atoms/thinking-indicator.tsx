export function ThinkingIndicator({ driver }: { driver: string | null }) {
  return (
    <div className="flex items-center gap-2 px-1 text-[12px] text-muted">
      <span className="flex gap-1">
        <span className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.3s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.15s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-accent" />
      </span>
      {driver ?? 'harness'} is working
    </div>
  );
}
