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
import { it, expect } from 'vitest';
import { screen, fireEvent } from '@/src/app/testing/renderHarness';
import { mountApp } from './appHarness';
import type { SeqRecord } from '@/src/domain/bio/types';

function setup(records: SeqRecord[], filename = 'fixture.fa') {
  const { container, deliver } = mountApp({ size: [920, 500] });
  deliver({ type: 'PARSE_SUCCESS', filename, records });
  return container;
}

it('resolves a clicked aligned bar to its biological feature', () => {
  const record: SeqRecord = { id: 'r', name: 'r', sequence: 'ACGT', alignedSequence: '--AC--GT--',
    features: [{ type: 'gene', name: 'gapped', start: 0, end: 4, strand: 1 }] };
  const container = setup([record]);
  const bar = container.querySelector('[data-annotation-part]');
  fireEvent.click(bar!);
  expect(screen.getByText('1..4')).toBeTruthy();
  expect(screen.getAllByText('4 bp')).toHaveLength(2);
  expect(screen.getByText('ACGT')).toBeTruthy();
});

it('changes only the source feature whose aligned details are open', () => {
  const features = ['untouched', 'target'].map(name => ({ type: 'gene', name, start: 0, end: 4, strand: 1 as const }));
  const container = setup([
    { id: 'r', name: 'r', sequence: 'ACGT', alignedSequence: '--AC--GT--', features },
    { id: 'other', name: 'other', sequence: 'ACGT', alignedSequence: '--AC--GT--', features: features.map(f => ({ ...f, name: `other-${f.name}` })) },
  ]);
  const open = (index: number) => fireEvent.click(container.querySelectorAll('[data-annotation-part]')[index]);
  const checked = () => screen.getByRole('switch', { name: 'Show sequence in viewer' }).getAttribute('aria-checked');
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  open(1);
  expect(screen.getByText('1..4')).toBeTruthy();
  expect(checked()).toBe('false');
  fireEvent.click(screen.getByRole('switch', { name: 'Show sequence in viewer' }));
  expect(checked()).toBe('true');
  close();
  for (const index of [0, 2, 3]) {
    open(index);
    expect(checked()).toBe('false');
    close();
  }
  open(1);
  expect(checked()).toBe('true');
  fireEvent.click(screen.getByRole('switch', { name: 'Show sequence in viewer' }));
  expect(checked()).toBe('false');
  close();
  open(1);
  expect(checked()).toBe('false');
});

it('returns focus to the surviving details invoker after extra-list autofocus and modal closure', () => {
  setup([{
    id: 'r', name: 'r', sequence: 'ATGAAATAA', moleculeType: 'dna', features: [{
      type: 'CDS', name: 'extra', start: 0, end: 9, strand: 1, segments: [{ start: 0, end: 9 }],
      metadata: { translation: 'MKVW', transl_table: '11' },
    }],
  }], 'r.gb');
  fireEvent.click(screen.getByRole('button', { name: 'Annotation Hub' }));
  const invoker = screen.getByRole('button', { name: 'Inspect extra on r' });
  invoker.focus(); fireEvent.click(invoker);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Extra stored translation positions' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('heading', { name: 'Annotation Details' })).toBeNull();
  expect(document.activeElement).toBe(invoker);
});
