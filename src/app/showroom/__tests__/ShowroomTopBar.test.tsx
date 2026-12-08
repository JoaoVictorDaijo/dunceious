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
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/src/app/testing/renderHarness';
import { ShowroomTopBar } from '../ShowroomTopBar';
import { useShowroomWorkspace } from '../useShowroomWorkspace';

function Harness({ onExplain }: { onExplain: (...args: unknown[]) => void }) {
  const workspace = useShowroomWorkspace();
  return <ShowroomTopBar workspace={workspace} tab="alignment" onTabChange={() => {}} toolsRef={() => {}} sidebarOpen={false} onToggleSidebar={() => {}} sidebarToggleRef={createRef()}
    isAlignmentLoaded={false} onExplain={onExplain} onExit={() => {}} />;
}

describe('ShowroomTopBar without an alignment', () => {
  it('gives Conservation its reason and leaves it off, as the workbench does', () => {
    const onExplain = vi.fn();
    render(<Harness onExplain={onExplain} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layers 3/4' }));
    const menu = screen.getByRole('group', { name: 'Layer options' });
    const conservation = within(menu).getByRole('button', { name: 'Conservation' });
    expect(conservation.getAttribute('aria-disabled')).toBe('true');
    expect(within(menu).getByText('Conservation needs an alignment: upload a pre-aligned FASTA first')).toBeTruthy();

    fireEvent.click(conservation);
    expect(onExplain).not.toHaveBeenCalled();
    expect(conservation.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Layers 3/4' })).toBeTruthy();
  });
});
