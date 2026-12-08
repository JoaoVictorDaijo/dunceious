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
import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '@/src/app/testing/renderHarness';
import SearchPanel from '../SearchPanel';
import { searchPanelProps } from './searchPanelFixture';
import type { SearchResult } from '@/src/domain/bio/types';

const hit: SearchResult = { cigar: '3=', recordId: 'synthetic', sequence: 'TAC', start: 3, end: 8, strand: -1,
  segments: [{ start: 3, end: 4 }, { start: 6, end: 8 }] };
function panelProps() {
  return searchPanelProps({
    searchQuery: 'TAC',
    searchMode: 'exact',
    searchResults: [hit], groupedSearchResults: { synthetic: { results: [hit], indices: [0] } },
    records: [{ id: 'synthetic', name: 'synthetic', sequence: 'AACGTA', features: [] }],
    getSequenceContext: () => ({ pre: 'AAC', match: 'GTA', post: '' }),
  });
}
it('passes reverse direction and aligned segments from the Annotate button', () => {
  const props = panelProps();
  render(<SearchPanel {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /^Annotate(?: match)?/ }));
  expect(props.onAnnotateMatch).toHaveBeenCalledWith('synthetic', 3, 8, 'Match: TAC', hit.segments, -1, undefined);
});
