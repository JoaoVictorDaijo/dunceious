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
import { scaleLinear } from 'd3';
import { expect, it, vi } from 'vitest';
import { fireEvent, render } from '@/src/app/testing/renderHarness';
import { Ruler } from '../Ruler';

it('jumps to the clicked alignment column after panning and zooming', () => {
  const onJump = vi.fn();
  const props = { width: 400, height: 30, sidebarWidth: 100, onJump };
  const { container, rerender } = render(<Ruler {...props} scrollX={0}
    xScale={scaleLinear().domain([0, 200]).range([0, 200])} />);
  rerender(<Ruler {...props} scrollX={40}
    xScale={scaleLinear().domain([0, 200]).range([0, 800])} />);
  const ruler = container.querySelector('svg')!;
  fireEvent.click(ruler, { clientX: 122 });

  // With the ruler at x=0, 122 - 100 + 40 = 62 px into the alignment.
  // At 4 px per column, column 15 spans [60, 64).
  expect(onJump).toHaveBeenCalledExactlyOnceWith(15);
});
