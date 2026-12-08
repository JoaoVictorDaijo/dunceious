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

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, renderHook } from '@/src/app/testing/renderHarness';
import { useFileDragActive } from '../useFileDragActive';

const files = { dataTransfer: { types: ['Files'] } };
function setup() {
  const { result } = renderHook(useFileDragActive);
  const drag = (event: 'dragEnter' | 'dragLeave' | 'drop' | 'dragEnd', data = files) =>
    act(() => { fireEvent[event](window, data); });
  return { result, drag };
}

describe('useFileDragActive', () => {
  it('tracks file drags across nested elements and ignores text drags', () => {
    const { result, drag } = setup();
    drag('dragEnter', { dataTransfer: { types: ['text/plain'] } });
    expect(result.current).toBe(false);
    drag('dragEnter');
    expect(result.current).toBe(true);
    drag('dragEnter');
    drag('dragLeave');
    expect(result.current).toBe(true);
    drag('dragLeave');
    expect(result.current).toBe(false);
  });

  it.each(['drop', 'dragEnd'] as const)('clears the drag and its nesting depth on %s', event => {
    const { result, drag } = setup();
    drag('dragEnter');
    drag('dragEnter');
    drag(event);
    expect(result.current).toBe(false);
    drag('dragEnter');
    drag('dragLeave');
    expect(result.current).toBe(false);
  });
});
