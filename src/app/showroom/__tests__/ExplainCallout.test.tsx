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
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/src/app/testing/renderHarness';
import type { ComponentProps } from 'react';
import { ExplainCallout, placeCallout } from '../ExplainCallout';

const viewport = { width: 844, height: 390 };
const size = { width: 300, height: 150 };

describe('placeCallout', () => {
  it('sits below the control, centred and kept on screen', () => {
    expect(placeCallout(new DOMRect(10, 10, 40, 30), size, viewport)).toEqual({ kind: 'anchored', top: 48, left: 8 });
    expect(placeCallout(new DOMRect(400, 10, 40, 30), size, viewport)).toEqual({ kind: 'anchored', top: 48, left: 270 });
  });

  it('goes above the control when there is no room below', () => {
    expect(placeCallout(new DOMRect(400, 300, 40, 30), size, viewport)).toEqual({ kind: 'anchored', top: 142, left: 270 });
  });

  it('becomes a bottom sheet without an anchor or room on either side', () => {
    expect(placeCallout(null, size, viewport)).toEqual({ kind: 'sheet' });
    expect(placeCallout(new DOMRect(400, 120, 40, 150), size, viewport)).toEqual({ kind: 'sheet' });
  });
});

function mountCallout(
  id: ComponentProps<typeof ExplainCallout>['id'],
  vars?: ComponentProps<typeof ExplainCallout>['vars'],
) {
  const onClose = vi.fn();
  const contents = (open: boolean) => <>
    <button>Project</button>
    <button>Next</button>
    {open && <ExplainCallout id={id} anchor={null} vars={vars} onClose={onClose} />}
  </>;
  const { rerender } = render(contents(false));
  const opener = screen.getByRole('button', { name: 'Project' });
  opener.focus();
  rerender(contents(true));
  return { opener, onClose, remove: () => rerender(contents(false)) };
}

describe('ExplainCallout', () => {
  it('closes on Got it', () => {
    const { onClose } = mountCallout('export');
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape and gives focus back to the control that opened it', () => {
    const { onClose, remove } = mountCallout('project');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    remove();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Project' }));
  });

  it('keeps Tab on Got it while open and gives focus back to the opener on close', () => {
    const { opener, remove } = mountCallout('copy');
    const gotIt = screen.getByRole('button', { name: 'Got it' });
    expect(document.activeElement).toBe(gotIt);
    expect(fireEvent.keyDown(gotIt, { key: 'Tab' })).toBe(false);
    expect(fireEvent.keyDown(gotIt, { key: 'Tab', shiftKey: true })).toBe(false);
    screen.getByRole('button', { name: 'Next' }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(gotIt);
    remove();
    expect(document.activeElement).toBe(opener);
  });

  it('fills a parameterised explanation from its values', () => {
    mountCallout('export-save', { fileName: 'demo.gb', format: 'GenBank', count: 4 });
    expect(screen.getByRole('dialog', { name: 'Export file' }).textContent).toContain('demo.gb, a GenBank file of these 4 sequences');
  });
});
