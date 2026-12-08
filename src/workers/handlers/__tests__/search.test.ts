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
import { runSearch } from '../search';
import type { SearchOptions, SearchWorkerRequest } from '@/src/workers/protocol';

function search(request: Omit<SearchWorkerRequest, 'requestId' | 'options'>, options: Partial<SearchOptions> = {}) {
  const response = runSearch({
    ...request,
    requestId: 1,
    options: { minIdentity: 80, strand: 'both', maxResults: 100, ...options },
  });
  if ('error' in response) throw new Error(response.error);
  return response.results;
}

describe('runSearch — guards & echo', () => {
  it('short-circuits an empty query to results:[] and echoes requestId', () => {
    const res = runSearch({ requestId: 7, searchQuery: '', records: [{ id: 'r1', sequence: 'ACGT' }], mode: 'exact',
      options: { minIdentity: 80, strand: 'both', maxResults: 100 } });
    expect(res).toEqual({ requestId: 7, results: [] });
  });

  it('returns the algorithm error as a string with the original request ID', () => {
    const res = runSearch({
      requestId: 7, searchQuery: 'A', mode: 'exact',
      records: [{ id: 'r', get sequence(): string { throw new Error('Sequence read failed'); } }],
      options: { minIdentity: 80, strand: 'fwd', maxResults: 100 },
    });
    expect(res).toEqual({ requestId: 7, error: 'Error: Sequence read failed' });
  });
});

describe('runSearch — exact mode', () => {
  it.each([
    [NaN, []], [-Infinity, []], [-1, [0, 1, 2]], [0.8, []], [2.8, [0, 1]], [Infinity, [0, 1, 2, 3]],
  ])('preserves exact slice semantics for a limit of %s', (maxResults, starts) => {
    const results = search({
      searchQuery: 'A', records: [{ id: 'r1', sequence: 'AAAA' }], mode: 'exact',
    }, { strand: 'fwd', maxResults });
    expect(results.map(hit => hit.start)).toEqual(starts);
  });

  it('finds a forward match with rebased coordinates', () => {
    const results = search({
      searchQuery: 'ACG', records: [{ id: 'r1', sequence: 'TTACGTT' }],
      mode: 'exact',
    }, { strand: 'fwd' });
    expect(results).toEqual([
      { cigar: '3=', start: 2, end: 5, sequence: 'ACG', recordId: 'r1', strand: 1, segments: [{ start: 2, end: 5 }] },
    ]);
  });

  it('finds a reverse-strand match remapped onto the forward coordinates', () => {
    const results = search({
      searchQuery: 'ACG', records: [{ id: 'r1', sequence: 'TTACGTT' }],
      mode: 'exact',
    }, { strand: 'rev' });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ strand: -1, start: 3, end: 6 });
  });

  it('skips the reverse strand for a protein molecule type', () => {
    const results = search({
      searchQuery: 'ACG', records: [{ id: 'r1', sequence: 'TTACGTT' }],
      mode: 'exact', moleculeType: 'protein',
    });
    // The only literal ACG follows TT and spans three residues.
    expect(results).toMatchObject([{ start: 2, end: 5 }]);
    expect(results.every(r => r.strand === 1)).toBe(true);
  });

  it('sorts by start then recordId and applies maxResults', () => {
    const results = search({
      searchQuery: 'A', records: [{ id: 'r1', sequence: 'AAA' }],
      mode: 'exact',
    }, { strand: 'fwd', maxResults: 2 });
    expect(results).toHaveLength(2);
    expect(results[0].start).toBeLessThanOrEqual(results[1].start);
  });
});

describe('runSearch — fuzzy mode', () => {
  it('reports the occurrence with its edits and identity', () => {
    const results = search({
      searchQuery: 'ACGTACGT',
      records: [{ id: 'r1', sequence: 'TTTACGTACGTTTT' }],
      mode: 'fuzzy',
    }, { strand: 'fwd' });
    expect(results).toEqual([{
      cigar: '8=', recordId: 'r1', strand: 1, start: 3, end: 11, sequence: 'ACGTACGT',
      edits: 0, identity: 100, segments: [{ start: 3, end: 11 }],
    }]);
  });
});

describe('runSearch — reverse fuzzy & exact tiebreak', () => {
  it('finds fuzzy hits on the reverse strand (strand -1)', () => {
    // 'TTTACGTACGTTTT' reverse-complemented contains 'ACGTACGT'.
    const results = search({
      searchQuery: 'ACGTACGT',
      records: [{ id: 'r1', sequence: 'TTTACGTACGTTTT' }],
      mode: 'fuzzy',
    }, { strand: 'rev' });
    expect(results.some(r => r.strand === -1)).toBe(true);
    results.forEach(r => expect(r.start).toBeLessThan(r.end));
  });
  it('breaks equal-start exact ties by recordId ascending', () => {
    const results = search({
      searchQuery: 'AAA',
      records: [{ id: 'r2', sequence: 'AAA' }, { id: 'r1', sequence: 'AAA' }],
      mode: 'exact',
    }, { strand: 'fwd' });
    const atZero = results.filter(r => r.start === 0);
    expect(atZero.map(r => r.recordId)).toEqual(['r1', 'r2']);
  });
});
