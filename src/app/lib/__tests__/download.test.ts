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
import { afterEach, expect, it, vi } from 'vitest';
import { Blob } from 'node:buffer';
import { downloadBlob } from '../download';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('downloads the original bytes under the requested filename and releases the URL', async () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:mock-url');
  const revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
  });
  vi.stubGlobal('Blob', Blob);
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));

  downloadBlob('hello', 'out.txt', 'text/plain');

  expect(createObjectURL).toHaveBeenCalledTimes(1);
  const [[blob]] = createObjectURL.mock.calls;
  expect(await blob.text()).toBe('hello');
  expect(blob.type).toBe('text/plain');
  expect(click).toHaveBeenCalledTimes(1);
  expect(click.mock.contexts[0]).toMatchObject({ href: 'blob:mock-url', download: 'out.txt', isConnected: false });
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
});
