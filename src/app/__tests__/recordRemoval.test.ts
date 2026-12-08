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

import { describe, expect, it } from 'vitest';
import type { SelectionArea, SeqRecord, SearchResult } from '@/src/domain/bio/types';
import {
  removeRecordFromProject,
  updateSelectionAfterRecordRemoval,
  sanitizeSearchStateAfterRecordRemoval,
} from '../recordRemoval';

function makeRecord(id: string): SeqRecord {
  return { id, name: id, sequence: 'ATGC', features: [] };
}

describe('removeRecordFromProject', () => {
  it('filters the removed record out of project records', () => {
    const records = [makeRecord('r1'), makeRecord('r2'), makeRecord('r3')];
    const original = structuredClone(records);
    const result = removeRecordFromProject(records, 'r2');

    expect(result).not.toBe(records);
    expect(records).toEqual(original);

    expect(result.map(r => r.id)).toEqual(['r1', 'r3']);
  });
});

const range = (recordIds: string[]): SelectionArea => ({ start: 2, end: 8, recordIds });

describe('updateSelectionAfterRecordRemoval', () => {
  it('clears active selection when it only referenced the removed record', () => {
    const selection = range(['r2']);

    expect(updateSelectionAfterRecordRemoval(selection, 'r2')).toBeNull();
  });

  it('removes only deleted record from multi-record active selection', () => {
    const selection = range(['r1', 'r2', 'r3']);

    expect(updateSelectionAfterRecordRemoval(selection, 'r2')).toEqual({
      start: 2,
      end: 8,
      recordIds: ['r1', 'r3'],
    });
  });

  it('returns null when there is no active selection', () => {
    expect(updateSelectionAfterRecordRemoval(null, 'r1')).toBeNull();
  });

  it('returns the selection unchanged when the removed record is not in it', () => {
    const selection = range(['r1', 'r3']);
    const result = updateSelectionAfterRecordRemoval(selection, 'r2');
    expect(result).toBe(selection);
  });
});

function makeResult(recordId: string): SearchResult {
  return { cigar: '3=', start: 0, end: 3, sequence: 'ATG', recordId, strand: 1 };
}

describe('sanitizeSearchStateAfterRecordRemoval', () => {
  const results = ['r1', 'r2', 'r1'].map(makeResult);

  it.each([
    ['surviving cursor with mixed selections', 1, [0, 1, 2], 1, [1]],
    ['deleted cursor', 0, [], -1, []],
    ['unset cursor', -1, [], -1, []],
    ['out-of-range cursor', 5, [], -1, []],
    ['surviving cursor with surviving selection', 1, [1], 1, [1]],
    ['stale selection index', 1, [1, 9], 1, [1, 9]],
  ] as const)('sanitizes a %s', (_scenario, cursor, selected, nextCursor, nextSelected) => {
    const { currentSearchIdx, selectedSearchIndices } = sanitizeSearchStateAfterRecordRemoval(
      results, cursor, new Set<number>(selected), 'r1',
    );
    expect(currentSearchIdx).toBe(nextCursor);
    expect([...selectedSearchIndices].sort((a, b) => a - b)).toEqual(nextSelected);
  });
});
