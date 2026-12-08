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
import { render, screen, fireEvent } from '@/src/app/testing/renderHarness';
import ComparisonMenu, { type ComparisonMenuProps } from '../ComparisonMenu';
import { DEFAULT_ALIGNMENT_COMPARISON } from '@/src/app/logic/alignmentComparison';
import type { SeqRecord } from '@/src/domain/bio/types';

const rec = (id: string, extra: Partial<SeqRecord> = {}): SeqRecord => ({ id, name: id, sequence: 'ACGT', alignedSequence: 'ACGT', features: [], ...extra });
const wuhan = rec('Wuhan-Hu-1');
const alpha = rec('Alpha', { visible: false });

function mount(overrides: Partial<ComparisonMenuProps> = {}) {
  return render(<ComparisonMenu settings={DEFAULT_ALIGNMENT_COMPARISON} onChange={vi.fn()}
    reference={wuhan} candidates={[wuhan, alpha]} {...overrides} />);
}

describe('ComparisonMenu', () => {
  it('names the reference on the button while a comparison is on', () => {
    mount({ settings: { ...DEFAULT_ALIGNMENT_COMPARISON, highlight: 'disagreements' } });
    expect(screen.getByRole('button', { name: 'Compare to reference' }).textContent).toBe('vs Wuhan-Hu-1');
  });

  it('changes the highlight, the reference and the dots', () => {
    const onChange = vi.fn();
    mount({ settings: { ...DEFAULT_ALIGNMENT_COMPARISON, highlight: 'disagreements' }, onChange });
    fireEvent.click(screen.getByRole('button', { name: 'Compare to reference' }));

    fireEvent.click(screen.getByRole('radio', { name: 'Identity' }));
    expect(onChange).toHaveBeenLastCalledWith({ referenceId: null, highlight: 'agreements', matchDots: true });

    const select = screen.getByLabelText('Reference') as HTMLSelectElement;
    expect(Array.from(select.options).map(option => option.textContent)).toEqual(['Wuhan-Hu-1', 'Alpha (hidden)']);
    fireEvent.change(select, { target: { value: 'Alpha' } });
    expect(onChange).toHaveBeenLastCalledWith({ referenceId: 'Alpha', highlight: 'disagreements', matchDots: true });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show identical residues as dots' }));
    expect(onChange).toHaveBeenLastCalledWith({ referenceId: null, highlight: 'disagreements', matchDots: false });
  });

  it('shows the resolved reference in the select', () => {
    mount({ settings: { ...DEFAULT_ALIGNMENT_COMPARISON, referenceId: 'gone' } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare to reference' }));
    expect((screen.getByLabelText('Reference') as HTMLSelectElement).value).toBe('Wuhan-Hu-1');
  });

  it('closes on Escape, returning focus to the button, and on a click outside', () => {
    mount({ candidates: [wuhan] });
    const button = screen.getByRole('button', { name: 'Compare to reference' });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('group', { name: 'Reference comparison' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Reference comparison' })).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group', { name: 'Reference comparison' })).toBeNull();
  });

  it('offers dots only while highlighting differences', () => {
    mount({ settings: { ...DEFAULT_ALIGNMENT_COMPARISON, highlight: 'agreements' }, candidates: [wuhan] });
    fireEvent.click(screen.getByRole('button', { name: 'Compare to reference' }));
    expect((screen.getByRole('checkbox', { name: 'Show identical residues as dots' }) as HTMLInputElement).disabled).toBe(true);
  });
});

it('renders the panel in a portal above content and Escape returns focus', () => {
  const { container } = mount();
  const trigger = screen.getByRole('button', { name: 'Compare to reference' });
  fireEvent.click(trigger);
  const panel = screen.getByRole('group', { name: 'Reference comparison' });
  expect(container.contains(panel)).toBe(false);
  fireEvent.pointerDown(screen.getByRole('radio', { name: 'Identity' }));
  expect(screen.getByRole('group', { name: 'Reference comparison' })).toBe(panel);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Reference comparison' })).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('moves keyboard focus into the comparison panel when opened', () => {
  mount({ candidates: [wuhan] });
  const trigger = screen.getByRole('button', { name: 'Compare to reference' });
  trigger.focus();
  fireEvent.click(trigger);
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Off' }));
});
