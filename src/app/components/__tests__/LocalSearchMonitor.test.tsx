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
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/src/app/testing/renderHarness';
import LocalSearchMonitor from '../search/LocalSearchMonitor';
import type { LocalSearchJob } from '../../hooks/useSearchWorker';
const job: LocalSearchJob = { phase: 'running', startedAt: 1000, progress: { phase: 'align' as const, streamsDone: 12, streamsTotal: 50, currentFraction: 0.5 } };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1000); vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
function monitor(initial = job) {
  const cancel = vi.fn();
  const view = render(<LocalSearchMonitor job={initial} onCancel={cancel} />);
  return { cancel, update: (next: LocalSearchJob) => view.rerender(<LocalSearchMonitor job={next} onCancel={cancel} />) };
}

it('waits one second, minimizes to a draggable pill, reopens and cancels', () => {
  const { cancel } = monitor();
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => vi.advanceTimersByTime(999));
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getAllByText('Local search')).toHaveLength(1);
  expect(screen.getByRole('status').textContent).toBe('Searching');
  expect(screen.getByText('12 of 50 record strands searched')).toBeTruthy();
  const progress = screen.getByRole('progressbar') as HTMLProgressElement;
  expect(progress.value).toBe(12);
  expect(progress.max).toBe(50);
  expect(screen.queryByText(/Current scoring pass|Enumeration continues/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Local search · 12\/50.*Open search job monitor/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(cancel).toHaveBeenCalledOnce();
});
it('never flashes a monitor for a fast search', () => {
  const { update } = monitor();
  update({ ...job, phase: 'done', endedAt: 1200 });
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('keeps a minimized terminal status distinct from no hits', () => {
  const { update } = monitor();
  act(() => vi.advanceTimersByTime(1000));
  fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
  update({ ...job, phase: 'cancelled', endedAt: 2000 });
  expect(screen.getByRole('button', { name: /Search cancelled/ })).toBeTruthy();
});

it('names the scoring pass in the monitor and minimized pill', () => {
  const scoringJob: LocalSearchJob = { ...job, progress: { ...job.progress, phase: 'score' } };
  const { update } = monitor(scoringJob);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('status').textContent).toBe('Scoring streams');
  expect(screen.getByText('12 of 50 record strands scored')).toBeTruthy();
  expect(screen.getByRole('progressbar', { name: 'Record strands scored' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
  expect(screen.getByRole('button', { name: /Scoring streams · 12\/50/ })).toBeTruthy();
  update(job);
  expect(screen.getByRole('button', { name: /Local search · 12\/50/ })).toBeTruthy();
});
