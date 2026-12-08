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
import { describe, it, expect, vi } from 'vitest';
import { useLayoutEffect, type ComponentProps } from 'react';
import { render, screen, fireEvent, within, stubResizeObserver, renderHook, act } from '@/src/app/testing/renderHarness';
import { useHubState } from '@/src/app/hooks/useHubState';
import { buildSequenceSections } from '@/src/app/logic/hubModel';
import { buildFeatureGroups } from '@/src/app/logic/featureComparison';
import type { SeqRecord } from '@/src/domain/bio/types';
import HubList from '../HubList';
import { useAppLogger } from '@/src/app/hooks/useAppLogger';
const records: SeqRecord[] = ['one', 'two', 'three'].map(id => ({ id, name: id, sequence: 'A'.repeat(100), features: [{ type: 'CDS', name: `${id}-gene`, start: 5, end: 25, strand: -1 }] }));
function Subject({ kind = 'sequences', offset = 0, values = records, height = 180, onFocusItem, pending = false }: {
  kind?: 'sequences' | 'features';
  offset?: number;
  values?: SeqRecord[];
  height?: number;
  onFocusItem?: ComponentProps<typeof HubList>['onFocusItem'];
  pending?: boolean;
}) {
  const state = useHubState();
  useLayoutEffect(() => { state.setTab(kind); state.setScrollOffset({ sequences: offset, features: offset }); }, [kind, offset]);
  const items = kind === 'sequences'
    ? buildSequenceSections(values, state.filters, { grouped: false }, 'load')
    : buildFeatureGroups(values, state.filters, false);
  return <>
    <button onClick={() => state.setDensity('comfortable')}>Comfortable</button>
    <button onClick={() => state.setJumpTarget({ key: 'three:0', serial: 1 })}>{pending ? 'Hidden jump' : 'Jump third'}</button>
    {pending && <output aria-label="Pending jump">{state.jumpTarget?.key ?? 'none'}</output>}
    <HubList state={state} kind={kind} items={items} height={height} onFocusItem={onFocusItem} />
  </>;
}
function currentCard(): HTMLElement {
  return document.querySelector<HTMLElement>('.hub-group-current')!;
}
describe('HubList', () => {

  it('pins the section at the restored offset and recomputes after density and jumps', () => {
    stubResizeObserver(); render(<Subject offset={210} />);
    expect(within(currentCard()).getByText('two')).toBeTruthy();
    fireEvent.click(screen.getByText('Comfortable'));
    expect(within(currentCard()).getByText('two')).toBeTruthy();
    fireEvent.click(screen.getByText('Jump third'));
    expect(within(currentCard()).getByText('three')).toBeTruthy();
  });
  it('folds rows and shows the composition summary', () => {
    render(<Subject />);
    const first = currentCard();
    fireEvent.click(within(first).getByRole('button', { name: 'Collapse one' }));
    expect(screen.queryByText('one-gene')).toBeNull();
    expect(within(first).getByText('1 CDS')).toBeTruthy();
  });
  it('shows the reverse strand glyph', () => {
    render(<Subject />); const arrow = screen.getAllByLabelText('Reverse strand')[0];
    expect(arrow.textContent).toBe('←');
  });
  it('shows an unknown-organism comparison without missing tags and with a cell per pool record', () => {
    render(<Subject kind="features" />);
    const pinned = within(currentCard());
    expect(pinned.getByText('not compared: organism unknown')).toBeTruthy();
    expect(pinned.queryByText(/missing in/)).toBeNull();
    const cells = within(pinned.getByRole('group', { name: 'Presence' })).getAllByRole('button');
    expect(cells).toHaveLength(3); expect(cells.map(c => c.className)).toEqual([expect.stringContaining('state-present'), expect.stringContaining('state-absent'), expect.stringContaining('state-absent')]);
  });
});

it('keeps the logging callback stable when a log entry changes', () => {
  const { result } = renderHook(useAppLogger);
  const first = result.current.addLog;
  act(() => result.current.addLog('new entry'));
  expect(result.current.addLog).toBe(first);
  expect(result.current.logs[0]).toContain('new entry');
});

it('clears unresolvable jumps before a later filter change can replay them', () => {
  render(<Subject values={records.slice(0, 1)} pending />); fireEvent.click(screen.getByText('Hidden jump'));
  expect(screen.getByLabelText('Pending jump').textContent).toBe('none');
});

it('updates the full track window from visible rows and hides it after folding', () => {
  render(<Subject />);
  const pinned = currentCard();
  const band = pinned.querySelector<HTMLElement>('[data-track-window]')!;
  expect(band.hidden).toBe(false);
  expect(band.style.left).toBe('5%'); expect(band.style.width).toBe('20%');
  expect(pinned.querySelector('[data-track-window-label]')?.textContent).toBe('6–25 in view');
  fireEvent.click(within(pinned).getByRole('button', { name: 'Collapse one' }));
  expect(pinned.querySelector('[data-track-window]')).toBeNull();
});

it('encloses both ends for an origin-crossing visible feature without explicit segments', () => {
  const crossing = { ...records[0], isCircular: true, features: [{ name: 'wrap', type: 'gene', start: 90, end: 10, strand: 1 as const }] };
  render(<Subject values={[crossing]} height={300} />);
  const band = currentCard().querySelector<HTMLElement>('[data-track-window]')!;
  expect(band.style.left).toBe('0%'); expect(band.style.width).toBe('100%');
});

it('spans the minimum start and maximum end when visible rows stay in file order', () => {
  const unordered = { ...records[0], features: [
    { name: 'late', type: 'gene', start: 60, end: 90, strand: 1 as const },
    { name: 'early', type: 'gene', start: 10, end: 30, strand: 1 as const },
  ] };
  render(<Subject values={[unordered]} height={400} />);
  const band = currentCard().querySelector<HTMLElement>('[data-track-window]')!;
  expect(band.style.left).toBe('10%'); expect(band.style.width).toBe('80%');
});

it('keeps list position when empty track space is clicked or Shift arrows are pressed', () => {
  const sequence = { ...records[0], features: [10, 30, 60].map(start => ({ name: `row-${start}`, type: 'gene', start, end: start + 5, strand: 1 as const })) };
  const { container } = render(<Subject values={[sequence]} height={160} />);
  const strip = within(currentCard()).getByRole('button', { name: /Genome strip/ });
  vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 29 } as DOMRect);
  const viewport = container.querySelector<HTMLElement>('.custom-scrollbar-pro.scrollbar-on-light')!;
  fireEvent.pointerDown(strip, { clientX: 900, clientY: 2, button: 0, pointerId: 1 });
  fireEvent.pointerMove(strip, { clientX: 1000, clientY: 2, pointerId: 1 });
  fireEvent.pointerUp(strip, { pointerId: 1 });
  fireEvent.click(strip, { clientX: 900, clientY: 2 });
  fireEvent.keyDown(strip, { key: 'ArrowRight', shiftKey: true });
  expect(viewport.scrollTop).toBe(0);
});

it('updates the current rail block after a jump and labels it with accession and name', () => {
  render(<Subject values={[{ ...records[0], accession: 'NC_045512', label: 'Wuhan-Hu-1' }, records[1]]} height={400} />);
  const rail = within(screen.getByLabelText('Overview rail'));
  const current = rail.getByRole('button', { name: 'Jump to one' });
  expect(current.getAttribute('data-tip')).toBe('NC_045512 · Wuhan-Hu-1');
  expect(current.getAttribute('aria-current')).toBe('true');
  fireEvent.click(rail.getByRole('button', { name: 'Jump to two' }));
  expect(rail.getByRole('button', { name: 'Jump to two' }).getAttribute('aria-current')).toBe('true');
});

it.each([
  { label: 'Display name', definition: 'Definition', isolate: 'Isolate', want: 'Display name' },
  { label: '', definition: 'Definition', isolate: 'Isolate', want: 'Isolate' },
  { label: '', definition: 'Definition', isolate: '', want: 'Definition' },
  { label: '', definition: '', isolate: '', want: '' },
])('uses the export tree name fallback for rail tooltips: $want', ({ label, definition, isolate, want }) => {
  const values = [{ ...records[0], accession: 'NC_045512', label, definition, features: [...records[0].features, { type: 'source', name: 'source', start: 0, end: 100, strand: 1 as const, metadata: { isolate } }] }];
  render(<Subject values={values} height={400} />);
  const block = within(screen.getByLabelText('Overview rail')).getByRole('button', { name: 'Jump to one' });
  expect(block.getAttribute('data-tip')).toBe(want ? `NC_045512 · ${want}` : 'NC_045512');
});

it('shows the pinned header during scrolling, compacts it and hides it between cards', () => {
  const sequence = { ...records[0], features: Array.from({ length: 12 }, (_, i) => ({ name: `row${i}`, type: 'gene', start: i * 5, end: i * 5 + 4, strand: 1 as const })) };
  const { container } = render(<Subject values={[sequence, records[1]]} />);
  const viewport = container.querySelector<HTMLElement>('.scrollbar-on-light')!;
  Object.defineProperties(viewport, { clientHeight: { configurable: true, value: 180 }, scrollHeight: { configurable: true, value: 1000 } });
  expect(screen.queryByRole('region', { name: 'Pinned section' })).toBeNull();
  fireEvent.scroll(viewport, { target: { scrollTop: 15 } });
  const collapsing = screen.getByRole('region', { name: 'Pinned section' });
  expect(collapsing.dataset.compact).toBe('false');
  fireEvent.scroll(viewport, { target: { scrollTop: 141 } });
  const bar = screen.getByRole('region', { name: 'Pinned section' });
  expect(bar.dataset.compact).toBe('true');
  const fullBand = container.querySelector<HTMLElement>('[data-hub-card="one"] [data-track-window]')!;
  const band = bar.querySelector<HTMLElement>('[data-pinned-compact] [data-track-window]')!;
  expect(band.style.left).toBe(fullBand.style.left);
  expect(band.style.width).toBe(fullBand.style.width);
  fireEvent.scroll(viewport, { target: { scrollTop: 670 } });
  expect(screen.queryByRole('region', { name: 'Pinned section' })).toBeNull();
});

it('scrolls by dragging or paging the overview rail and releases on pointer up', () => {
  const sequence = { ...records[0], features: Array.from({ length: 20 }, (_, i) => ({ name: `f${i}`, type: 'gene', start: i * 4, end: i * 4 + 3, strand: 1 as const })) };
  const { container } = render(<Subject values={[sequence, records[1]]} />);
  const viewport = container.querySelector<HTMLElement>('.scrollbar-on-light')!;
  expect(viewport.tabIndex).toBe(0);
  const rail = screen.getByLabelText('Overview rail');
  const first = within(rail).getByRole('button', { name: 'Jump to one' });
  expect(first.tabIndex).toBe(-1);
  const thumb = rail.querySelector<HTMLElement>('[data-scroll-thumb]')!;
  fireEvent(thumb, new MouseEvent('pointerdown', { bubbles: true, clientY: 10 }));
  fireEvent(thumb, new MouseEvent('pointermove', { bubbles: true, clientY: 60 }));
  expect(viewport.scrollTop).toBeGreaterThan(0);
  const moved = viewport.scrollTop;
  fireEvent(thumb, new MouseEvent('pointerup', { bubbles: true }));
  fireEvent(thumb, new MouseEvent('pointermove', { bubbles: true, clientY: 90 }));
  expect(viewport.scrollTop).toBe(moved);
  fireEvent.click(rail, { clientY: 179 });
  expect(viewport.scrollTop).toBeGreaterThan(moved);
  fireEvent.click(within(rail).getByRole('button', { name: 'Jump to two' }));
  expect(within(rail).getByRole('button', { name: 'Jump to two' }).getAttribute('aria-current')).toBe('true');
});

it('mounts a 200,000-interval track and focuses its full bounds', () => {
  const focused = vi.fn();
  const record: SeqRecord = { ...records[0], sequence: 'A'.repeat(400001), features: [], tracks: [{
    id: 'large', name: 'large signal', kind: 'line',
    data: Array.from({ length: 200000 }, (_, i) => ({ start: i * 2 + 1, end: i * 2 + 3, value: i })),
  }] };
  render(<Subject values={[record]} height={400} onFocusItem={focused} />);
  expect(screen.getByText('200000 data points')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open in viewport' }));
  expect(focused).toHaveBeenCalledWith({ recordId: 'one', start: 1, end: 400001, label: 'large signal', length: 400000 }, { key: 'one:track:large', label: 'large signal' });
});

it('opens a placed track in aligned columns and disables a wholly unplaced track', () => {
  const onFocusItem = vi.fn();
  const record: SeqRecord = {id:'r',name:'r',sequence:'ACGT',alignedSequence:'--ACGT',features:[],tracks:[
    {id:'q',name:'Placed',data:[{start:0,end:1,value:7}]},
    {id:'bad',name:'Unplaced',data:[{start:9,end:10,value:7}]},
  ]};
  const view = render(<Subject values={[record]} height={500} onFocusItem={onFocusItem} />);
  const buttons = view.getAllByRole('button',{name:'Open in viewport'});
  fireEvent.click(buttons[0]);
  expect(onFocusItem.mock.calls[0][0]).toEqual({recordId:'r',start:2,end:3,label:'Placed',length:1});
  expect((buttons[1] as HTMLButtonElement).disabled).toBe(true);
  expect(buttons[1].getAttribute('data-tip')).toContain('1 of 1 intervals not drawn');
  fireEvent.click(buttons[1]);
  expect(onFocusItem).toHaveBeenCalledTimes(1);
});
