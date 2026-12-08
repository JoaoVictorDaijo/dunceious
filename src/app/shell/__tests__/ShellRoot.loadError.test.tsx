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
import { expect, it, vi } from 'vitest';
import type {} from 'vitest/jsdom';
import { fireEvent, render, screen } from '@/src/app/testing/renderHarness';
import ShellRoot from '../ShellRoot';

vi.mock('../../App', () => { throw new Error('chunk gone'); });

it('offers a reload instead of a blank page', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<ShellRoot env={{ coarsePointer: false, screenWidth: 1440, screenHeight: 900, search: '' }} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Something went wrong loading Dunceious.');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    const navigation = vi.fn();
    jsdom.virtualConsole.on('jsdomError', navigation);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
      // jsdom reports unsupported navigation when the real reload boundary is reached.
      expect(navigation).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        message: 'Not implemented: navigation to another Document',
      }));
    } finally {
      jsdom.virtualConsole.off('jsdomError', navigation);
    }
  } finally {
    quiet.mockRestore();
  }
});
