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
import { splitRecords } from '../recordSplitter';

describe('splitRecords', () => {
  it.each([
    ['returns an empty array for empty input', '', 0],
    ['returns an empty array for whitespace-only input', '   \n  ', 0],
    ['splits a single record terminated by //', 'LOCUS TEST\nORIGIN\n        1 atg\n//\n', 1],
    ['handles Windows-style line endings (CRLF)', 'LOCUS R1\r\n//\r\nLOCUS R2\r\n//\r\n', 2],
    ['ignores blank-only segments between records', '\n\nLOCUS R1\n//\n\n\nLOCUS R2\n//\n', 2],
  ])('%s', (_label, input, count) => {
    expect(splitRecords(input)).toHaveLength(count);
  });

  it('splits two records', () => {
    const input = 'LOCUS R1\n//\nLOCUS R2\n//\n';
    const parts = splitRecords(input);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain('LOCUS R1');
    expect(parts[1]).toContain('LOCUS R2');
  });
});
