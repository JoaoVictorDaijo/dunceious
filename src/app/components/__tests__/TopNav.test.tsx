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
import { useState } from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, stubResizeObserver } from '@/src/app/testing/renderHarness';
import TopNav, { type TopNavProps } from '../TopNav';
import HubToolbar from '../hub/HubToolbar';
import ImportMenu from '../hub/ImportMenu';
import { useHubState } from '@/src/app/hooks/useHubState';
import { createPortal } from 'react-dom';
const noop = () => {};
const defaults: TopNavProps = { sidebarOpen: true, onToggleSidebar: noop, activeTab: 'alignment', onTabChange: noop, featureColors: {}, onSetFeatureColors: noop, showAlignmentControls: true, dragMode: 'select', onDragModeChange: noop, showAnnotations: true, onToggleAnnotations: noop, showTracks: true, onToggleTracks: noop, showTranslation: true, onToggleTranslation: noop, showConservation: false, onToggleConservation: noop, isAlignmentLoaded: false, sessionMoleculeType: 'nucleotide', onSaveProject: () => null, onOpenProject: noop, onClearWorkspace: noop, sequenceCount: 0 };
function Subject() {
  const [mode, setMode] = useState<'alignment' | 'features'>('alignment');
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const state = useHubState();
  return <><TopNav {...defaults} activeTab={mode} onTabChange={setMode} showAlignmentControls={mode === 'alignment'} toolsRef={setSlot} />{mode === 'features' && slot && createPortal(<HubToolbar state={state} matchIndex={-1} matchCount={0} onNavigate={noop} onExport={noop} imports={<ImportMenu state={state} onFileUpload={noop} onAlignmentUpload={noop} onAnnotationUpload={noop} onProjectUpload={noop} />} />, slot)}</>;
}
describe('workspace header', () => {
  it('keeps the same centred switcher and swaps only the tools', () => {
    barWidth = 1920;
    render(<Subject />);
    const switcher = screen.getByRole('group', { name: 'Workspace' });
    const viewport = within(switcher).getByRole('button', { name: 'Visual Viewport' });
    expect(viewport.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('group', { name: 'Drag mode' })).toBeTruthy();
    fireEvent.click(within(switcher).getByRole('button', { name: 'Annotation Hub' }));
    expect(within(switcher).getAllByRole('button')).toHaveLength(2);
    expect(viewport.getAttribute('aria-pressed')).toBe('false');
    expect(within(switcher).getByRole('button', { name: 'Annotation Hub' }).getAttribute('aria-pressed')).toBe('true');
    const tools = screen.getByLabelText('Workspace tools');
    expect(within(tools).getByRole('searchbox', { name: 'Search annotations' })).toBeTruthy();
    for (const name of ['Import', 'Export…']) expect(within(tools).getByRole('button', { name })).toBeTruthy();
    expect(within(tools).queryByRole('button', { name: 'Add annotation' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Drag mode' })).toBeNull();
  });
  it('toggles layers in the popover and explains unavailable layers', () => {
    const toggle = vi.fn(); render(<TopNav {...defaults} sessionMoleculeType="protein" onToggleTracks={toggle} />);
    fireEvent.click(screen.getByRole('button', { name: /^Layers/ }));
    const popover = screen.getByRole('group', { name: 'Layer options' });
    fireEvent.click(within(popover).getByRole('button', { name: 'Tracks' }));
    expect(toggle).toHaveBeenCalledOnce();
    expect(within(popover).getByText('Translation does not apply to a peptide session')).toBeTruthy();
    expect(within(popover).getByText(/Conservation needs at least two aligned sequences/)).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group', { name: 'Layer options' })).toBeNull();
  });
});

let barWidth = 900;
beforeEach(() => {
  barWidth = 900;
  stubResizeObserver();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const key = this.getAttribute('data-topbar-measure');
    const widths: Record<string, number> = { 'brand-full': 345, 'brand-plain': 221, 'brand-toggle': 40, 'modes-full': 344, 'modes-short': 250, 'modes-icon': 100,
      'layers-full': 557, 'layers-tight': 540, 'layers-short': 470, 'layers-menu': 270, 'hub-full': 450, 'hub-icon': 350, 'hub-narrow': 290 };
    const width = this.tagName === 'NAV' ? barWidth : key ? widths[key] ?? 0 : 0;
    return { width, height: 64, left: 0, right: width, top: 0, bottom: 64 } as DOMRect;
  });
});
afterEach(() => vi.restoreAllMocks());

describe('fixed compression order', () => {
  it('keeps the layer popover at 900', () => {
    render(<TopNav {...defaults} />);
    fireEvent.click(screen.getByRole('button', { name: /^Layers/ }));
    expect(screen.getByRole('group', { name: 'Layer options' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('group', { name: 'Layer options' }), { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Layers/ }));
  });
});
