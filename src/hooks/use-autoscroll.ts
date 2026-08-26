import { useEffect, useRef } from 'react';
import { AUTOSCROLL_SLACK_PX } from '../consts/chat';

export function useAutoscroll(dependency: unknown) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Only follow the tail when the reader is already there, so scrolling up to
  // re-read an earlier turn is not yanked back down by the next message.
  const pinned = useRef(true);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onScroll = () => {
      const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
      pinned.current = distance < AUTOSCROLL_SLACK_PX;
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => node.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (node && pinned.current) node.scrollTop = node.scrollHeight;
  }, [dependency]);

  return ref;
}
