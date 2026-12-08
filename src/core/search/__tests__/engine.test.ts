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
import { degenerateToRegex } from '../query';
import { reverseComplement } from '@/src/domain/bio';

it('matches an exact DNA query', () => {
  const regex = degenerateToRegex('ACGT');
  expect(regex.test('ACGT')).toBe(true);
  expect(regex.test('TTTT')).toBe(false);
});

it.each([
  { behavior: 'IUPAC N', query: 'N', matches: ['A', 'C', 'G', 'T'], misses: [] },
  { behavior: 'IUPAC R', query: 'R', matches: ['A', 'G'], misses: ['C'] },
  { behavior: 'adjacent ambiguity codes', query: 'RY', matches: ['AC', 'GT'], misses: ['AG'] },
  { behavior: 'empty query', query: '', matches: [], misses: ['ACGT'] },
])('compiles $behavior', ({ query, matches, misses }) => {
  for (const target of matches) expect(degenerateToRegex(query).test(target)).toBe(true);
  for (const target of misses) expect(degenerateToRegex(query).test(target)).toBe(false);
});

describe('exact sequence search (degenerateToRegex)', () => {
  const TARGET = 'AAATTTCCCGGG';

  it('finds an exact substring match', () => {
    const re = degenerateToRegex('TTT');
    const m = re.exec(TARGET);
    expect(m).not.toBeNull();
    expect(m!.index).toBe(3);
  });

  it('finds no match when query is absent', () => {
    const re = degenerateToRegex('AAAA');
    expect(re.exec(TARGET)).toBeNull();
  });

  it('finds multiple non-overlapping matches', () => {
    const seq = 'ATGATG';
    const re = degenerateToRegex('ATG');
    const matches: number[] = [];
    let m;
    while ((m = re.exec(seq)) !== null) {
      matches.push(m.index);
      re.lastIndex = m.index + 1;
    }
    expect(matches).toEqual([0, 3]);
  });

  it('finds a match on the reverse complement strand', () => {
    // 'CCC' in forward → 'GGG' is its RC; search for GGG on RC of TARGET
    const rc = reverseComplement(TARGET);
    const re = degenerateToRegex('GGG');
    const m = re.exec(rc);
    expect(m).not.toBeNull();
  });

  it('matches through alignment gaps', () => {
    const re = degenerateToRegex('ACGT');
    const m = re.exec('AAA A-C--G---T TTT'.replace(/\s/g, ''));
    expect(m).not.toBeNull();
  });
});
