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
import { expect, it, vi } from 'vitest';
import { fireEvent, render } from '@/src/app/testing/renderHarness';
import Sidebar, { type SidebarProps } from '../Sidebar';

const noop = () => {};
const props: SidebarProps = {
  open: true, activeTab: 'features', records: [], transposedRecords: [], activeSelection: null,
  onSetActiveSelection: noop, alignmentLength: 0, onSetJumpTo: noop, onFileUpload: noop,
  onAlignmentUpload: noop, onAnnotationUpload: noop, onProjectUpload: noop,
  onExportSelection: noop, onExportSelectionJson: noop, onStartNewFeature: noop, logs: [],
  searchQuery: '', onSearchQueryChange: noop, searchMode: 'exact', onSearchModeChange: noop,
  searchOptions: { minIdentity: 80, strand: 'both', maxResults: 100 }, onSearchOptionsChange: noop,
  isSearching: false, onSearch: noop, onClearSearch: noop, onSelectSearchResult: noop,
  searchResults: [], groupedSearchResults: {}, currentSearchIdx: -1, onSetCurrentIdx: noop,
  selectedSearchIndices: new Set(), onSetSelectedIndices: noop,
  onSetActiveTab: noop, onRemoveRecord: noop, onToggleRecordSelection: noop,
  onJoinAllInRecord: noop, onJoinSelectedMatches: noop, onAnnotateMatch: noop,
  getSequenceContext: () => ({ pre: '', match: '', post: '' }), isProteinSession: false,
};
it('offers both selection FASTA modes and disables aligned mode for unaligned rows', () => {
  const exported = vi.fn();
  const record = { id: 'a', name: 'a', sequence: 'ACGT', alignedSequence: 'AC--GT', features: [] };
  const view = render(<Sidebar {...props} activeTab="alignment" records={[record]} transposedRecords={[record]} activeSelection={{ start: 1, end: 5, recordIds: [] }} onExportSelection={exported} />);
  const details = view.container.querySelector('details')!;
  fireEvent.click(details.querySelector('summary')!);
  const buttons = details.querySelectorAll('button');
  expect(buttons[0].textContent).toBe('Aligned, with gaps');
  expect(buttons[0].disabled).toBe(false);
  fireEvent.click(buttons[0]); fireEvent.click(buttons[1]);
  expect(exported.mock.calls).toEqual([['aligned'], ['original']]);
  view.rerender(<Sidebar {...props} activeTab="alignment" records={[{ ...record, alignedSequence: undefined }]} activeSelection={{ start: 1, end: 3, recordIds: [] }} />);
  expect(view.container.querySelector('details button')?.hasAttribute('disabled')).toBe(true);
});

it.each([
  { alignedSequence: 'AC--GT', start: 1, end: 5, disabled: false, tip: null },
  { alignedSequence: 'AC--GT', start: 6, end: 8, disabled: true, tip: 'The selection is outside the alignment' },
  { alignedSequence: undefined, start: 1, end: 5, disabled: true, tip: 'No row is aligned' },
])('explains aligned-export refusal only when needed: $start-$end, $tip', ({ alignedSequence, start, end, disabled, tip }) => {
  const record = { id: 'a', name: 'a', sequence: 'ACGT', alignedSequence, features: [] };
  const raw = { id: 'u', name: 'u', sequence: 'TTTTTTTT', features: [] };
  const view = render(<Sidebar {...props} activeTab="alignment" records={[record, raw]} activeSelection={{ start, end, recordIds: [] }} />);
  const button = view.container.querySelector<HTMLButtonElement>('details button')!;
  expect(button.disabled).toBe(disabled);
  expect(button.getAttribute('data-tip')).toBe(tip);
});
