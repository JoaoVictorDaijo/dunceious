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
import { makeUniqueId, sanitizeId } from '../idHelpers';

describe('makeUniqueId', () => {
  it.each([
    ['seq4', ['seq1', 'seq2', 'seq3'], 'seq4'],
    ['seq1', ['seq1', 'seq2', 'seq1'], 'seq1_1'],
    ['seq1', ['SEQ1', 'seq2'], 'seq1_1'],
    ['seq1', ['seq1', 'seq1_1', 'seq1_2', 'seq1_3'], 'seq1_4'],
    ['seq1', [], 'seq1'],
    ['Seq1', ['Seq1', 'Seq2'], 'Seq1_1'],
    ['seq1', ['SeQ1', 'SEQ2', 'seq1_1'], 'seq1_2'],
  ])('allocates %s against %j as %s', (base, existing, expected) => {
    expect(makeUniqueId(base, existing)).toBe(expected);
  });
});

describe('sanitizeId', () => {
  it.each([
    ['my seq (A)', 'my_seq_A'],
    [' __a;=b&,%[c]"\'\t ', 'a_b_c'],
    ['___ ;[]()', 'seq'],
    ['', 'seq'],
    ['NC_001.2:ref-3', 'NC_001.2:ref-3'],
  ])('sanitizes %j to %j', (raw, expected) => {
    expect(sanitizeId(raw)).toBe(expected);
  });

  it('checks suffixes against every existing ID case-insensitively', () => {
    expect(makeUniqueId('seq1', ['seq1', 'SEQ1_1'])).toBe('seq1_2');
    expect(makeUniqueId('my seq (A)', [])).toBe('my_seq_A');
  });
});
