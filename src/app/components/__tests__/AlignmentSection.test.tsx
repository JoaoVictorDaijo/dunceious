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
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/src/app/testing/renderHarness';
import { createAlignmentProgress } from '@/src/app/logic/remoteAlignment';
import AlignmentSection from '../AlignmentSection';

afterEach(() => vi.useRealTimers());

function mount(count: number, state?: Parameters<typeof AlignmentSection>[0]['state']) {
  const onOpen = vi.fn();
  const view = render(<AlignmentSection count={count} state={state} onOpen={onOpen} />);
  return { onOpen, update: (next: number, progress = state) => view.rerender(
    <AlignmentSection count={next} state={progress} onOpen={onOpen} />,
  ) };
}

describe('Alignment section', () => {
  it('disables alignment with no records and opens configuration when records are loaded', () => {
    const { onOpen, update } = mount(0);
    const button = screen.getByRole('button', { name: 'Align sequences' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
    update(2);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('data-tip')).toBe("Send the loaded sequences to EMBL-EBI's servers for alignment, then overlay the result");
    expect(screen.getByText('MAFFT · Kalign · Clustal Ω · MUSCLE via EMBL-EBI')).toBeTruthy();
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('shows the engine, live stage and elapsed time, and reopens the monitor while locked', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-09T12:00:10.000Z'));
    const progress = createAlignmentProgress('kalign', 2, 100, Date.now() - 10000);
    const { onOpen, update } = mount(2, { ...progress, phase: 'queued', jobId: 'job', since: Date.now() });
    expect(screen.getByRole('status').textContent).toBe('Kalign · Queued at EBI');
    expect(document.querySelector('[data-alignment-progress]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Kalign · Queued at EBI · 10 s');
    act(() => vi.advanceTimersByTime(1000));
    expect(document.querySelector('[data-alignment-progress]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Kalign · Queued at EBI · 11 s');
    update(2, { ...progress, phase: 'running', jobId: 'job', since: Date.now() });
    expect(screen.getByRole('status').textContent).toBe('Kalign · Aligning');
    const button = screen.getByRole('button', { name: 'Alignment running' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('data-tip')).toBe('Show the running alignment');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledOnce();
    update(2, { phase: 'idle' });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Align sequences' })).toBeTruthy();
  });
});
