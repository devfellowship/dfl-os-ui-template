import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DFLOS_STUB } from '../../consts/dflos-stub';
import { ChatPanel } from './chat-panel';

afterEach(cleanup);

describe('ChatPanel', () => {
  it('tells the operator when no harness driver is installed', () => {
    render(<ChatPanel dflos={{ ...DFLOS_STUB, harness: { cmd: null, driver: null, sessionPrefix: 'web-' } }} />);
    expect(screen.getByText(/No DFLOS harness driver found/)).toBeTruthy();
  });

  it('renders the transcript in order', () => {
    const dflos = {
      ...DFLOS_STUB,
      activeId: 'a',
      messages: [
        { id: '1', role: 'user' as const, text: 'ping', at: 0 },
        { id: '2', role: 'assistant' as const, text: 'pong', at: 0 },
      ],
    };
    render(<ChatPanel dflos={dflos} />);
    expect(screen.getByText('ping')).toBeTruthy();
    expect(screen.getByText('pong')).toBeTruthy();
  });

  it('sends the trimmed text on Enter and clears the box', () => {
    const send = vi.fn();
    render(<ChatPanel dflos={{ ...DFLOS_STUB, activeId: 'a', send }} />);
    const box = screen.getByPlaceholderText('Message the harness…') as HTMLTextAreaElement;

    fireEvent.change(box, { target: { value: '  restart nginx  ' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    expect(send).toHaveBeenCalledWith('restart nginx');
    expect(box.value).toBe('');
  });

  it('keeps Shift+Enter as a newline instead of a send', () => {
    const send = vi.fn();
    render(<ChatPanel dflos={{ ...DFLOS_STUB, activeId: 'a', send }} />);
    const box = screen.getByPlaceholderText('Message the harness…');

    fireEvent.change(box, { target: { value: 'line one' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });

    expect(send).not.toHaveBeenCalled();
  });

  it('blocks the composer while a turn is in flight', () => {
    render(<ChatPanel dflos={{ ...DFLOS_STUB, activeId: 'a', pending: true }} />);
    const box = screen.getByPlaceholderText('Message the harness…') as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText(/is working/)).toBeTruthy();
  });

  it('blocks the composer when no session is open', () => {
    render(<ChatPanel dflos={DFLOS_STUB} />);
    const box = screen.getByPlaceholderText('Create a session to begin') as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
  });
});
