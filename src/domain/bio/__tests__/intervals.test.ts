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
import { clipInterval, clipSegments, splitWrapAround } from '../intervals';

// ---------------------------------------------------------------------------
// clipInterval
// ---------------------------------------------------------------------------

describe('clipInterval', () => {
  it.each([
    ['returns the interval unchanged when it fits exactly inside the bounds', 2, 8, 0, 10, { start: 2, end: 8 }],
    ['clips the start to the minimum bound', 0, 8, 3, 10, { start: 3, end: 8 }],
    ['clips the end to the maximum bound', 2, 15, 0, 10, { start: 2, end: 10 }],
    ['clips both ends simultaneously', 0, 20, 5, 15, { start: 5, end: 15 }],
    ['handles a single-position interval', 5, 6, 0, 10, { start: 5, end: 6 }],
  ] as const)('%s', (_label, start, end, min, max, expected) => {
    expect(clipInterval(start, end, min, max)).toEqual(expected);
  });

  it.each([
    ['returns null when the interval is entirely before the min bound', 0, 3, 5, 10, null],
    ['returns null when the interval is entirely after the max bound', 12, 20, 0, 10, null],
    // end === min → clippedStart(5) >= clippedEnd(5)
    ['returns null when the interval ends exactly at the min bound', 0, 5, 5, 10, null],
    ['returns null when the interval starts exactly at the max bound', 10, 20, 0, 10, null],
    // start === end → clippedStart >= clippedEnd → null
    ['handles a zero-width interval at a valid position', 5, 5, 0, 10, null],
  ] as const)('%s', (_label, start, end, min, max, expected) => {
    expect(clipInterval(start, end, min, max)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// clipSegments
// ---------------------------------------------------------------------------

describe('clipSegments', () => {
  it('returns an empty array for an empty segment list', () => {
    expect(clipSegments([], 0, 100)).toEqual([]);
  });

  it('keeps segments entirely inside the viewport', () => {
    expect(clipSegments([{ start: 10, end: 20 }], 0, 100)).toEqual([{ start: 10, end: 20 }]);
  });

  it('removes segments entirely outside the viewport', () => {
    expect(clipSegments([{ start: 200, end: 300 }], 0, 100)).toEqual([]);
  });

  it('clips segments that partially overlap the viewport', () => {
    expect(clipSegments([{ start: 50, end: 150 }], 0, 100)).toEqual([{ start: 50, end: 100 }]);
  });

  it('handles multiple segments with mixed visibility', () => {
    const segments = [
      { start: 0, end: 10 },   // fully inside
      { start: 50, end: 150 }, // partially inside
      { start: 200, end: 300 }, // fully outside
    ];
    expect(clipSegments(segments, 0, 100)).toEqual([
      { start: 0, end: 10 },
      { start: 50, end: 100 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// splitWrapAround
// ---------------------------------------------------------------------------

describe('splitWrapAround', () => {
  it.each([
    ['returns a single segment for a non-wrap interval', 2, 8, 10, [{ start: 2, end: 8 }]],
    ['returns a single segment when start equals end (degenerate)', 5, 5, 10, [{ start: 5, end: 5 }]],
    // start=8, end=3 on a length-10 sequence → [8,10) and [0,3)
    [
      'splits a wrap-around interval into two segments',
      8, 3, 10, [
        { start: 8, end: 10 },
        { start: 0, end: 3 },
      ],
    ],
    // start=10 is not < seqLength (10), so only [0,3)
    ['omits the first segment when start equals seqLength', 10, 3, 10, [{ start: 0, end: 3 }]],
    // end=0 → only [8,10)
    ['omits the second segment when end is 0', 8, 0, 10, [{ start: 8, end: 10 }]],
    // start=0, end=0 on length 10 → start <= end, single segment [0,0)
    ['returns one empty interval for equal endpoints at the origin', 0, 0, 10, [{ start: 0, end: 0 }]],
  ] as const)('%s', (_label, start, end, seqLength, expected) => {
    expect(splitWrapAround(start, end, seqLength)).toEqual(expected);
  });
});
