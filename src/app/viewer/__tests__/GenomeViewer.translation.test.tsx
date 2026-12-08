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
import { render, fireEvent } from '@/src/app/testing/renderHarness';
import type { SeqRecord } from '@/src/domain/bio/types';
import { installViewerDom, viewerElement } from './viewerHarness';

beforeEach(installViewerDom);
afterEach(() => { vi.restoreAllMocks(); });

function setup(showTranslation = true, moleculeType: SeqRecord['moleculeType'] = 'dna') {
  const records: SeqRecord[] = ['first', 'second'].map(id => ({
    id, name: id, sequence: 'A'.repeat(1000), moleculeType, features: [
      { type: 'CDS', name: 'fwd', start: 0, end: 300, strand: 1, segments: [{ start: 0, end: 300 }] },
      { type: 'CDS', name: 'rev', start: 0, end: 300, strand: -1, segments: [{ start: 0, end: 300 }] },
    ],
  }));
  return render(viewerElement({ records, showTranslation }));
}

function zoomIn(view: ReturnType<typeof render>, times = 9) {
  const button = view.getByRole('button', { name: 'Zoom in' });
  for (let i = 0; i < times; i++) fireEvent.click(button);
}

const row = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`[data-viewer-record="${id}"]`)!;

it('opens and closes translation when zoom crosses the drawing threshold', () => {
  const view = setup();
  const first = row(view.container, 'first');
  const forward = first.querySelector<HTMLElement>('[data-translation-band="forward"]')!;
  expect(forward.getAttribute('aria-hidden')).toBe('true');

  zoomIn(view);
  expect(forward.getAttribute('aria-hidden')).toBe('false');

  fireEvent.click(view.getByRole('button', { name: 'Zoom out' }));
  expect(forward.getAttribute('aria-hidden')).toBe('true');
});

it.each([
  [false, 'dna'],
  [true, 'protein'],
] as const)('keeps translation hidden with toggle %s and molecule %s', (showTranslation, moleculeType) => {
  const view = setup(showTranslation, moleculeType);
  zoomIn(view);
  expect(view.container.querySelector('[data-translation-band][aria-hidden="false"]')).toBeNull();
});

it('explains on the translation band when a CDS names a genetic code NCBI does not define', () => {
  const records: SeqRecord[] = [{
    id: 'odd', name: 'odd', sequence: 'ATG'.repeat(300), moleculeType: 'dna',
    features: [{ type: 'CDS', name: 'odd', start: 0, end: 300, strand: 1, metadata: { transl_table: '7' } }],
  }];
  const view = render(viewerElement({ records, showTranslation: true }));
  expect(view.container.querySelector('[data-genetic-code-warning]')).toBeNull();
  zoomIn(view);
  const warning = view.container.querySelector<HTMLElement>('[data-genetic-code-warning]');
  expect(warning?.dataset.tip).toBe('⚠ /transl_table=7 is not an NCBI genetic code. Residues assume table 1 (Standard) and may be wrong at code-sensitive codons such as TGA.');
});

it('covers both spans of an origin-crossing CDS with the genetic-code warning', () => {
  const records: SeqRecord[] = [{
    id: 'wrap', name: 'wrap', sequence: 'ATG'.repeat(40), moleculeType: 'dna',
    features: [{ type: 'CDS', name: 'wrap', start: 90, end: 9, strand: 1, metadata: { transl_table: '7' },
      segments: [{ start: 90, end: 120 }, { start: 0, end: 9 }] }],
  }];
  const view = render(viewerElement({ records, showTranslation: true }));
  zoomIn(view);
  const spans = [...view.container.querySelectorAll<HTMLElement>('[data-genetic-code-warning]')];
  expect(spans).toHaveLength(2);
  const lefts = spans.map(span => parseFloat(span.style.left)).sort((a, b) => a - b);
  const widths = spans.sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left))
    .map(span => parseFloat(span.style.width));
  expect(widths[0]).toBeGreaterThan(0);
  expect(widths[1] / widths[0]).toBeCloseTo(30 / 9);
  expect((lefts[1] - lefts[0]) / widths[0]).toBeCloseTo(90 / 9);
});
