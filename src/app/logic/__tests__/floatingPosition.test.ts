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

import { expect, it } from 'vitest';
import { clampPosition, movePosition, restorePosition } from '../floatingPosition';

const size = { width: 200, height: 48 };
const viewport = { width: 1000, height: 800 };

it.each([
  [{ x: -30, y: -1 }, viewport, { x: 0, y: 0 }],
  [{ x: 999, y: 900 }, viewport, { x: 800, y: 752 }],
  [{ x: 123.5, y: 456 }, viewport, { x: 123.5, y: 456 }],
  [{ x: 20, y: 30 }, { width: 100, height: 20 }, { x: 0, y: 0 }],
])('clamps %o in %o to %o', (point, bounds, expected) => {
  expect(clampPosition(point, size, bounds)).toEqual(expected);
});

it.each([
  ['ArrowLeft', false, { x: 90, y: 100 }],
  ['ArrowRight', false, { x: 110, y: 100 }],
  ['ArrowUp', false, { x: 100, y: 90 }],
  ['ArrowDown', false, { x: 100, y: 110 }],
  ['ArrowRight', true, { x: 150, y: 100 }],
  ['Enter', true, null],
])('moves with %s (shift=%s)', (key, shift, expected) => {
  expect(movePosition({ x: 100, y: 100 }, key, shift, size, viewport)).toEqual(expected);
});

it('clamps a keyboard step at the edge', () => {
  expect(movePosition({ x: 795, y: 745 }, 'ArrowDown', true, size, viewport)).toEqual({ x: 795, y: 752 });
});

it('restores fitting positions, including an exact edge, and resets invalid positions to the corner', () => {
  for (const [point, bounds, expected] of [
    [{ x: 800, y: 752 }, viewport, { x: 800, y: 752 }],
    [{ x: 801, y: 400 }, viewport, { x: 780, y: 720 }],
    [null, viewport, { x: 780, y: 720 }],
    [null, { width: 210, height: 60 }, { x: 0, y: 0 }],
  ] as const) {
    expect(restorePosition(point, size, bounds)).toEqual(expected);
  }
});
