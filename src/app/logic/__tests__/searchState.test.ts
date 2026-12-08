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

import { describe, it, expect } from 'vitest';
import {
  groupedSearchResults,
  joinSegments,
  getSequenceContext,
  completedSearchFor,
} from '../searchState';
import type { SearchResult, SeqRecord } from '@/src/domain/bio/types';
import type { SearchWorkerRequest } from '@/src/workers/protocol';

const mk = (o: Partial<SearchResult>): SearchResult => ({
  cigar: '1=', start: 0, end: 1, sequence: 'A', recordId: 'r1', strand: 1, ...o,
});

describe('groupedSearchResults', () => {
  it('groups by recordId preserving each result list index', () => {
    const out = groupedSearchResults([mk({ recordId: 'r1' }), mk({ recordId: 'r2' }), mk({ recordId: 'r1' })]);
    expect(out.r1.results).toHaveLength(2);
    expect(out.r1.indices).toEqual([0, 2]);
    expect(out.r2.indices).toEqual([1]);
  });
  it('returns an empty object for no results', () => {
    expect(groupedSearchResults([])).toEqual({});
  });
});

describe('joinSegments', () => {
  it.each([
    ['record', 'fewer than two matches', [mk({ start: 0, end: 5 })], 'few'],
    ['record', 'mixed strands', [mk({ strand: 1 }), mk({ strand: -1 })], 'mixed'],
    ['selection', 'mixed record IDs', [mk({ recordId: 'r1' }), mk({ recordId: 'r2' })], 'mixed'],
    ['selection', 'mixed strands', [mk({ recordId: 'r1', strand: 1 }), mk({ recordId: 'r1', strand: -1 })], 'mixed'],
    ['selection', 'fewer than two results', [mk({ recordId: 'r1' })], 'few'],
  ] satisfies ['record' | 'selection', string, SearchResult[], 'mixed' | 'few'][])(
    'in %s mode, refuses %s', (mode, _case, hits, error) => {
      expect(joinSegments(hits, mode)).toEqual({ error });
    },
  );

  it.each([
    ['record', [{ start: 0, end: 5 }, { start: 10, end: 15 }]],
    ['selection', [{ start: 10, end: 15 }, { start: 0, end: 5 }]],
  ] as const)('spans the hits in %s mode and preserves its segment ordering', (mode, segments) => {
    expect(joinSegments([mk({ start: 10, end: 15 }), mk({ start: 0, end: 5 })], mode)).toEqual({
      start: 0, end: 15, segments,
    });
  });
});

describe('getSequenceContext', () => {
  const rec = (seq: string, aligned?: string): SeqRecord => ({
    id: 'r1', name: 'r1', sequence: seq, alignedSequence: aligned, features: [],
  });
  it.each([
    ['returns empty strings when the record is missing', undefined, 3, 6, undefined, { pre: '', match: '', post: '' }],
    ['limits context to two bases', rec('ACGTACGTAC'), 3, 6, 2, { pre: 'CG', match: 'TAC', post: 'GT' }],
    ['clamps at both sequence edges', rec('ACGT'), 0, 4, 8, { pre: '', match: 'ACGT', post: '' }],
    ['prefers alignedSequence over sequence', rec('ACGT', 'A-CGT'), 0, 3, 2, { pre: '', match: 'A-C', post: 'GT' }],
  ] as const)('%s', (_case, record, start, end, length, expected) => {
    const result = length === undefined
      ? getSequenceContext(record, start, end)
      : getSequenceContext(record, start, end, length);
    expect(result).toEqual(expected);
  });
});

function request(overrides: Partial<SearchWorkerRequest> = {}): SearchWorkerRequest {
  return {
    searchQuery: 'ACGU',
    records: [],
    mode: 'exact',
    moleculeType: 'dna',
    options: { minIdentity: 80, strand: 'both', maxResults: 100 },
    ...overrides,
  };
}

describe('completedSearchFor', () => {
  const matrixScore = (q: string, r: string) => q === r ? 5 : -4;

  it.each([
    {
      label: 'exact maps to iupac', input: request(), local: false, score: undefined,
      expected: { query: 'ACGU', mode: 'iupac', alphabet: 'nucleotide', options: { minIdentity: 80, strand: 'both', maxResults: 100 } },
    },
    {
      label: 'fuzzy without local maps to whole', local: false, score: undefined,
      input: request({
        searchQuery: 'MKW', mode: 'fuzzy', moleculeType: 'protein',
        options: { fuzzyMethod: 'local', minIdentity: 75, strand: 'fwd', maxResults: 20 },
      }),
      expected: { query: 'MKW', mode: 'whole', alphabet: 'protein', options: { fuzzyMethod: 'local', minIdentity: 75, strand: 'fwd', maxResults: 20 } },
    },
    {
      label: 'local carries matrixScore', input: request({ mode: 'fuzzy', moleculeType: 'rna' }), local: true, score: matrixScore,
      expected: { query: 'ACGU', mode: 'local', alphabet: 'nucleotide', options: { minIdentity: 80, strand: 'both', maxResults: 100 }, matrixScore },
    },
  ])('$label', ({ input, local, score, expected }) => {
    expect(completedSearchFor(input, local, score)).toStrictEqual(expected);
  });

  it('options are copied, not shared', () => {
    const input = request({ moleculeType: undefined });
    const completed = completedSearchFor(input, false);

    input.options.minIdentity = 95;
    input.options.strand = 'rev';
    input.options.maxResults = 1;

    expect(completed.options).toStrictEqual({ minIdentity: 80, strand: 'both', maxResults: 100 });
    expect(completed.alphabet).toBe('nucleotide');
  });
});
