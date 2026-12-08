/*
 * Dunceious
 * Copyright (C) 2026 João Victor Daijo and Murilo Cassiano
 *
 * This file is part of Dunceious.
 *
 * Dunceious is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Dunceious is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Dunceious.  If not, see <https://www.gnu.org/licenses/>.
 */

// @vitest-environment jsdom
import AlignmentJobPill from '../AlignmentJobPill';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, stubResizeObserver } from '@/src/app/testing/renderHarness';
import { createAlignmentProgress, type RemoteAlignmentState } from '@/src/app/logic/remoteAlignment';

const capture = vi.fn();
const release = vi.fn();
const state: RemoteAlignmentState = {
  ...createAlignmentProgress('mafft', 2, 100, 0), phase: 'done', jobId: 'job', elapsed: 1000,
};

beforeEach(() => {
  stubResizeObserver();
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    readonly pointerId: number;
    readonly isPrimary: boolean;
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.isPrimary = init.isPrimary ?? true;
      this.pointerType = init.pointerType ?? 'mouse';
    }
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mount() {
  const onOpen = vi.fn();
  const view = render(<AlignmentJobPill state={state} onOpen={onOpen} />);
  const button = screen.getByRole('button', { name: /open alignment job monitor/i }) as HTMLButtonElement;
  Object.assign(button, { setPointerCapture: capture, releasePointerCapture: release, hasPointerCapture: () => true });
  return { ...view, button, onOpen };
}

function point(button: HTMLElement, phase: 'down' | 'move' | 'up', x: number, y: number, extra: PointerEventInit = {}) {
  const init = { pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, ...extra };
  if (phase === 'down') fireEvent.pointerDown(button, init);
  if (phase === 'move') fireEvent.pointerMove(button, init);
  if (phase === 'up') fireEvent.pointerUp(button, init);
}

it('opens the monitor after a small pointer movement', () => {
  const { button, onOpen } = mount();
  point(button, 'down', 800, 740);
  point(button, 'move', 802, 741);
  point(button, 'up', 802, 741);
  fireEvent.click(button);
  expect(onOpen).toHaveBeenCalledOnce();
});

it.each(['mouse', 'touch', 'pen'])('drags with %s, captures the pointer and suppresses the following click', pointerType => {
  const { button, onOpen } = mount();
  point(button, 'down', 800, 740, { pointerType });
  expect(capture).toHaveBeenCalledWith(1);
  point(button, 'move', 600, 540, { pointerType });
  expect(button.getAttribute('data-state')).toBe('dragging');
  point(button, 'up', 600, 540, { pointerType });
  expect(release).toHaveBeenCalledWith(1);
  fireEvent.click(button, { detail: 1 });
  expect(onOpen).not.toHaveBeenCalled();
  point(button, 'down', 600, 540);
  point(button, 'up', 600, 540);
  fireEvent.click(button);
  expect(onOpen).toHaveBeenCalledOnce();
});

it('ignores secondary buttons and unrelated pointers', () => {
  const { button } = mount();
  point(button, 'down', 800, 740, { button: 2 });
  point(button, 'move', 200, 200);
  expect(button.getAttribute('data-state')).toBe('idle');
  point(button, 'down', 800, 740);
  point(button, 'down', 900, 700, { pointerId: 2, isPrimary: false });
  point(button, 'move', 300, 300, { pointerId: 2 });
  point(button, 'up', 300, 300, { pointerId: 2 });
  expect(button.getAttribute('data-state')).toBe('idle');
  point(button, 'move', 600, 540);
  expect(button.getAttribute('data-state')).toBe('dragging');
});

it.each(['pointerCancel', 'lostPointerCapture'] as const)('ends a drag on %s and preserves keyboard activation', event => {
  const { button, onOpen } = mount();
  point(button, 'down', 800, 740);
  point(button, 'move', 600, 540);
  fireEvent[event](button, { pointerId: 1 });
  point(button, 'move', 100, 100);
  expect(button.getAttribute('data-state')).toBe('idle');
  fireEvent.keyDown(button, { key: 'Enter' });
  fireEvent.click(button, { detail: 0 });
  expect(onOpen).toHaveBeenCalledOnce();
});

it('handles movement keys without scrolling or opening the monitor', () => {
  const { button, onOpen } = mount();
  button.focus();
  expect(fireEvent.keyDown(button, { key: 'ArrowLeft' })).toBe(false);
  expect(onOpen).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
  fireEvent.click(button, { detail: 0 });
  expect(onOpen).toHaveBeenCalledOnce();
});

it('describes movement and announces stage changes outside the drag handle', () => {
  const { button, rerender, onOpen } = mount();
  expect(button.getAttribute('aria-label')).toMatch(/open.*monitor/i);
  const description = screen.getByText(/drag.*arrow.*shift/i);
  expect(button.getAttribute('aria-describedby')).toBe(description.id);
  const status = screen.getByRole('status');
  expect(status.contains(button)).toBe(false);
  expect(status.getAttribute('aria-live')).toBe('polite');
  expect(status.textContent).toBe('Aligned');
  rerender(<AlignmentJobPill state={{ ...state, phase: 'failed', reason: 'network', detail: 'Offline' }} onOpen={onOpen} />);
  expect(status.textContent).toMatch(/Alignment failed/);
  expect(status.textContent).not.toMatch(/1 s/);
});
