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
import { render } from '@/src/app/testing/renderHarness';
import { ConservationTrack } from '../ConservationTrack';

it('draws the supplied score at its alignment column after scrolling', () => {
  const path: Array<[number, number]> = [];
  const stroke = vi.fn(() => [...path]);
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({
      scale() {},
      clearRect() {},
      beginPath: () => { path.length = 0; },
      moveTo: (x: number, y: number) => path.push([x, y]),
      lineTo: (x: number, y: number) => path.push([x, y]),
      closePath() {},
      fill() {},
      stroke,
    }) as unknown as CanvasRenderingContext2D,
  );
  try {
    const props = { scores: [0, 0, 0.75, 0], viewportWidth: 25, height: 30,
      xScale: scaleLinear().domain([0, 4]).range([0, 40]) };
    const { rerender } = render(<ConservationTrack {...props} scrollX={0} />);
    stroke.mockClear();
    rerender(<ConservationTrack {...props} scrollX={15} />);

    // Column 2 is 20 px from the origin, so scrolling 15 px puts it at x=5.
    // The score 0.75 is 15 px up a 20 px plot with a baseline at y=25.
    expect(stroke.mock.results[0]?.value).toContainEqual([5, 10]);
  } finally { canvas.mockRestore(); }
});
