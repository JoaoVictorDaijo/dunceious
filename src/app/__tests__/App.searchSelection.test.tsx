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
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@/src/app/testing/renderHarness';
import type GenomeViewer from '@/src/app/viewer/GenomeViewer';
import { mountApp } from './appHarness';

vi.mock('@/src/app/viewer/GenomeViewer', () => ({ default: ({ activeSelection, onSelectionChange }: ComponentProps<typeof GenomeViewer>) => <>
  <output aria-label="Viewport selection">{JSON.stringify(activeSelection)}</output>
  <button onClick={() => onSelectionChange({ start: 2, end: 4, recordIds: ['r'] })}>Select manually</button>
  <button onClick={() => onSelectionChange({ start: 0, end: 2, recordIds: ['r'] })}>Select same range manually</button>
</> }));

function mountSearch() {
  const { workers, deliver } = mountApp({ delivery: 'async' });
  deliver({ type: 'PARSE_SUCCESS', filename: 'search.fa', records: [{ id: 'r', name: 'r', sequence: 'ACGT', features: [] }] });
  return workers;
}

async function search() {
  mountSearch();
  fireEvent.change(screen.getByPlaceholderText('Enter IUPAC sequence...'), { target: { value: 'AC' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await waitFor(() => expect(screen.getByLabelText('Viewport selection').textContent).toBe('{"start":0,"end":2,"recordIds":["r"]}'));
}

describe('search selection ownership', () => {
  it('clears the selection created by search', async () => {
    await search();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Viewport selection').textContent).toBe('null');
    expect((screen.getByPlaceholderText('Enter IUPAC sequence...') as HTMLInputElement).value).toBe('');
  });
  it.each([
    { button: 'Select manually', selection: '{"start":2,"end":4,"recordIds":["r"]}' },
    { button: 'Select same range manually', selection: '{"start":0,"end":2,"recordIds":["r"]}' },
  ])('retains a later manual selection: $button', async ({ button, selection }) => {
    await search();
    fireEvent.click(screen.getByRole('button', { name: button }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Viewport selection').textContent).toBe(selection);
    expect((screen.getByPlaceholderText('Enter IUPAC sequence...') as HTMLInputElement).value).toBe('');
  });
});

describe('search result limit input', () => {
  it.each(['exact', 'fuzzy'] as const)('restores a cleared limit to the visible default before %s search', async mode => {
    const workers = mountSearch();
    if (mode === 'fuzzy') fireEvent.click(screen.getByRole('button', { name: 'Fuzzy' }));
    const limit = within(screen.getByText('Result limit').parentElement!).getByRole('spinbutton') as HTMLInputElement;
    fireEvent.change(limit, { target: { value: '' } });
    expect(limit.value).toBe('');
    fireEvent.change(screen.getByPlaceholderText(mode === 'exact' ? 'Enter IUPAC sequence...' : 'Enter query sequence...'), { target: { value: 'AC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    const requests = workers.flatMap(worker => worker.requests).filter(request => 'mode' in request);
    expect(requests).toHaveLength(1);
    expect(requests[0].options.maxResults).toBe(100);
    expect(limit.value).toBe('100');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annotate match 0–2 in r' })).toBeTruthy());
    await waitFor(() => expect(screen.getByLabelText('Viewport selection').textContent).toBe('{"start":0,"end":2,"recordIds":["r"]}'));
  });
});
