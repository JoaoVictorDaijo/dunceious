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
import { pickShell, type ShellEnv } from '../pickShell';

const phone: ShellEnv = { coarsePointer: true, screenWidth: 390, screenHeight: 844, search: '' };

it.each([
  ['phone', {}, 'greeter'],
  ['rotated phone', { screenWidth: 844, screenHeight: 390 }, 'greeter'],
  ['tablet', { screenWidth: 768, screenHeight: 1024 }, 'desktop'],
  ['mouse', { coarsePointer: false }, 'desktop'],
  ['desktop override', { search: '?shell=desktop' }, 'desktop'],
  ['greeter override', { coarsePointer: false, search: '?shell=greeter' }, 'greeter'],
  ['unknown override', { search: '?shell=mobile' }, 'greeter'],
] as const)('chooses the shell for %s', (_scenario, input, expected) => {
  expect(pickShell({ ...phone, ...input })).toBe(expected);
});
