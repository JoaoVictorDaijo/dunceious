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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, installCanvasRecorder, type CanvasRecorder } from '@/src/app/testing/renderHarness';
import { UNLOCK_TAPS } from '@/src/app/logic/easterEgg';
import CentralDogmaEgg from '../CentralDogmaEgg';
import StatusBar from '../StatusBar';

let recorder: CanvasRecorder;
beforeEach(() => { recorder = installCanvasRecorder(); });

function openEgg(replay = false) {
  const onClose = vi.fn();
  const view = render(<CentralDogmaEgg replay={replay} onClose={onClose} />);
  return { ...view, onClose };
}

describe('CentralDogmaEgg', () => {

  it('draws the transcribed mRNA on the replay canvas', () => {
    openEgg(true);
    act(() => { vi.advanceTimersByTime(32); });
    expect(recorder.texts()).toContain("5′ mRNA");
  });
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('still closes at once from the close button', () => {
    const { onClose } = openEgg();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('opens a replay on the finished protein', () => {
    openEgg(true);
    expect(screen.getByText('DUNCEIOUS expressed')).toBeTruthy();
    expect(screen.getByLabelText('Translated protein').textContent).toMatch(/^D.*U.*N.*C.*E.*I.*O.*U.*S/);
  });

  it('plays a replay again on request', () => {
    openEgg(true);
    fireEvent.click(screen.getByRole('button', { name: /Play animation/ }));
    expect(screen.queryByText('DUNCEIOUS expressed')).toBeNull();
  });

});

describe('StatusBar version taps', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reopens the finished egg on a tap after it has been unlocked', () => {
    render(<StatusBar sessionMoleculeType={null} />);
    const version = screen.getByText(/^Dunceious v/);
    for (let i = 0; i < UNLOCK_TAPS; i++) fireEvent.click(version);
    expect(screen.queryByText('DUNCEIOUS expressed')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(version);
    expect(screen.getByText('DUNCEIOUS expressed')).toBeTruthy();
  });
});
