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

import { it, expect } from 'vitest';
import { runSearch } from '../handlers/search';
import type { SearchOptions, SearchWorkerRequest } from '../protocol';

const records = [
  { id: 'r1', sequence: 'AATTCCGGAATTCCGG' },
  { id: 'r2', sequence: 'TTGGAATTTTGG' },
];

function search(searchQuery: string, strand: SearchOptions['strand'],
  { records: input = records, mode = 'exact', minIdentity = 80, maxResults = 100 }: {
    records?: SearchWorkerRequest['records'];
    mode?: SearchWorkerRequest['mode'];
    minIdentity?: number;
    maxResults?: number;
  } = {},
) {
  return runSearch({ searchQuery, records: input, mode, options: { minIdentity, strand, maxResults } });
}

it('exact search finds forward-strand hits', () => {
  const resp = search('AATT', 'fwd');
  expect('results' in resp).toBe(true);
  if ('results' in resp) {
    expect(resp.results.length).toBeGreaterThan(0);
    resp.results.forEach(r => {
      expect(r.strand).toBe(1);
      expect(typeof r.recordId).toBe('string');
      expect(typeof r.start).toBe('number');
      expect(typeof r.end).toBe('number');
    });
  }
});

it('exact search finds reverse-strand hits', () => {
  const resp = search('AATT', 'rev');
  // AATT is its own reverse complement. There are two copies in r1 and one in r2.
  expect(resp).toMatchObject({ results: [
    { recordId: 'r1', start: 0, end: 4 },
    { recordId: 'r2', start: 4, end: 8 },
    { recordId: 'r1', start: 8, end: 12 },
  ] });
  if ('results' in resp) {
    resp.results.forEach(r => expect(r.strand).toBe(-1));
  }
});

it('single-character query is supported', () => {
  const resp = search('A', 'both');
  expect('results' in resp).toBe(true);
  if ('results' in resp) {
    expect(resp.results.length).toBeGreaterThan(0);
  }
});

it('empty query returns empty results', () => {
  const resp = search('', 'both');
  expect('results' in resp).toBe(true);
  if ('results' in resp) {
    expect(resp.results).toHaveLength(0);
  }
});

it('maxResults limits the number of returned hits', () => {
  const resp = search('AA', 'fwd', { records: [{ id: 'big', sequence: 'AAAAAAAAAAAAAAAAAAAAA' }], maxResults: 3 });
  if ('results' in resp) {
    expect(resp.results.length).toBeLessThanOrEqual(3);
  }
});

it('fuzzy search finds approximate forward-strand hits', () => {
  const resp = search('AATC', 'fwd', { mode: 'fuzzy', minIdentity: 75 });
  expect('results' in resp).toBe(true);
  if ('results' in resp) {
    expect(resp.results.length).toBeGreaterThan(0);
    resp.results.forEach(r => {
      expect(r.strand).toBe(1);
      expect(r.identity).toBeGreaterThanOrEqual(75);
    });
  }
});

it('fuzzy search supports reverse strand output', () => {
  const resp = search('CCAA', 'rev', { mode: 'fuzzy', minIdentity: 75 });
  expect('results' in resp).toBe(true);
  if ('results' in resp) {
    expect(resp.results.length).toBeGreaterThan(0);
    resp.results.forEach(r => expect(r.strand).toBe(-1));
  }
});

it('results carry recordId and segments fields', () => {
  const resp = search('CCGG', 'fwd', { records: [{ id: 'r1', sequence: 'AATTCCGGTT' }], maxResults: 10 });
  // The sole CCGG follows four bases and spans four bases.
  expect(resp).toMatchObject({ results: [{ start: 4, end: 8 }] });
  if ('results' in resp && resp.results.length > 0) {
    const hit = resp.results[0]!;
    expect(hit.recordId).toBe('r1');
    expect(Array.isArray(hit.segments)).toBe(true);
  }
});
