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
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@/src/app/testing/renderHarness';
import { useHubState } from '@/src/app/hooks/useHubState';
import FilterBar from '../FilterBar';
function Subject() {
  const state = useHubState();
  return <><FilterBar state={state} types={new Map([['CDS', 2]])} keys={['one']} featureColors={{ CDS: 'purple' }} /><output aria-label="Filter state">{state.filters.strand} {state.density} {state.filters.types.size}</output></>;
}
describe('filter segments', () => {
  it('sets the same strand and density states through labelled buttons', () => {
    render(<Subject />);
    const strand = screen.getByRole('group', { name: 'Strand' });
    fireEvent.click(within(strand).getByRole('button', { name: 'Reverse strand only' }));
    expect(screen.getByLabelText('Filter state').textContent).toBe('rev compact 0');
    fireEvent.click(within(screen.getByRole('group', { name: 'Density' })).getByRole('button', { name: 'Comfortable' }));
    expect(screen.getByLabelText('Filter state').textContent).toBe('rev comfortable 0');
    fireEvent.click(within(strand).getByRole('button', { name: 'Forward strand only' }));
    fireEvent.click(within(strand).getByRole('button', { name: 'All strands' }));
    expect(screen.getByLabelText('Filter state').textContent).toBe('all comfortable 0');
  });
  it('toggles the type filter and its pressed state', () => {
    render(<Subject />);
    const chip = screen.getByRole('button', { name: 'CDS 2' });
    fireEvent.click(chip); expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Filter state').textContent).toBe('all compact 1');
    fireEvent.click(chip); expect(chip.getAttribute('aria-pressed')).toBe('false');
  });
});

it('offers all filter controls and types on both tabs', () => {
  function Filters() {
    const state = useHubState();
    return <><button onClick={() => state.setTab('features')}>Features</button><FilterBar state={state} types={new Map(Array.from({ length: 20 }, (_, i) => [`type${i}`, 1]))} keys={['one']} /></>;
  }
  render(<Filters />);
  for (const features of [false, true]) {
    if (features) fireEvent.click(screen.getByRole('button', { name: 'Features' }));
    const controls = document.querySelector<HTMLElement>('[data-filter-controls]')!;
    expect(within(controls).getByRole('group', { name: 'Density' })).toBeTruthy();
    expect(within(controls).getByRole('button', { name: 'Expand all' })).toBeTruthy();
    expect(within(controls).getByRole('button', { name: 'Collapse all' })).toBeTruthy();
    if (features) expect(within(controls).getByRole('button', { name: 'Only missing or odd length' })).toBeTruthy();
    const types = document.querySelector<HTMLElement>('[data-filter-types]')!;
    expect(within(types).getAllByRole('button', { name: /^type\d+ 1$/ })).toHaveLength(20);
  }
});

it('allows adding an annotation only when unlocked', () => {
  const add = vi.fn();
  function AddSubject({ locked }: { locked: boolean }) {
    const state = useHubState();
    return <FilterBar state={state} types={new Map()} keys={[]} onStartNewFeature={add} locked={locked} />;
  }
  const { rerender } = render(<AddSubject locked={false} />);
  const button = screen.getByRole('button', { name: 'Add annotation' });
  fireEvent.click(button);
  expect(add).toHaveBeenCalledOnce();
  rerender(<AddSubject locked />);
  expect(button).toHaveProperty('disabled', true);
  fireEvent.click(button);
  expect(add).toHaveBeenCalledOnce();
});
