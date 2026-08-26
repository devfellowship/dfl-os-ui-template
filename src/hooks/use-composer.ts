import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { COMPOSER_MAX_HEIGHT_PX } from '../consts/composer';

export function useComposer(onSubmit: (text: string) => void, disabled: boolean) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, COMPOSER_MAX_HEIGHT_PX)}px`;
  }, [text]);

  const submit = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSubmit(trimmed);
    setText('');
  }, [text, disabled, onSubmit]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key !== 'Enter' || event.shiftKey) return;
      event.preventDefault();
      submit();
    },
    [submit],
  );

  return { text, setText, inputRef, submit, onKeyDown, canSend: text.trim().length > 0 && !disabled };
}
