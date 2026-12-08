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
import { createOriginCrossingRecord } from '@/src/app/testing/fixtures/originCrossing';
import type { ComponentProps } from 'react';
import { it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@/src/app/testing/renderHarness';
import AnnotationRow from '../AnnotationRow';
const noop = () => {};
type RowProps = ComponentProps<typeof AnnotationRow>;
function renderRow(record: RowProps['record'], feature: RowProps['feature'], overrides: Partial<RowProps> = {}) {
  return render(<AnnotationRow record={record} feature={feature} rowKey={`${record.id}:0`} kind="sequences"
    selected={false} current={false} lastFocused={false} onSelect={noop} onInspect={noop} onEdit={noop}
    onFocus={noop} onDelete={noop} onCurrent={noop} onHover={noop} {...overrides} />);
}
it('keeps hover actions focusable, named and in details-edit-viewport-delete order', () => {
  const open = vi.fn();
  const { container } = renderRow({ id: 'x', name: 'x', sequence: 'AAAAAA', features: [] },
    { name: 'gene', type: 'CDS', start: 0, end: 6, strand: 1 }, { onFocus: open });
  const actions = container.querySelector<HTMLElement>('[data-row-actions]')!;
  expect(within(actions).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(['Inspect gene on x', 'Edit gene on x', 'Open gene on x in viewport', 'Delete gene on x']);
  for (const button of within(actions).getAllByRole('button')) { expect(button.tabIndex).toBe(0); expect(button.dataset.tip).toBeTruthy(); button.focus(); expect(document.activeElement).toBe(button); }
  fireEvent.click(screen.getByRole('button', { name: 'Open gene on x in viewport' })); expect(open).toHaveBeenCalledOnce();
  expect(screen.getByLabelText('Forward strand').textContent).toBe('→');
});

it('shows feature identity, display name, actions and the last-focused state', () => {
  const record = { id: 'x', accession: 'NC_x', label: 'A very long display name '.repeat(20), name: 'x', sequence: 'AAAAAA', features: [] };
  const { container } = renderRow(record, { name: 'A very long annotation name '.repeat(20), type: 'CDS', start: 0, end: 6, strand: 1 }, { kind: 'features', lastFocused: true });
  const cell = container.querySelector('[data-name-cell]')!;
  expect(cell.contains(container.querySelector('[data-row-actions]'))).toBe(true);
  expect(cell.contains(screen.getByText('Last focused'))).toBe(true);
  expect(cell.querySelector('[data-row-display-name]')?.textContent).toBe(record.label);
});

it.each([['sequences', 0, 'join(2427..3308,1..1758)', '2,640 bp'], ['features', 1, 'join(2992..3308,1..964)', '1,281 bp']] as const)('shows the joined location and biological length in %s rows', (kind, index, location, length) => {
  const record = createOriginCrossingRecord();
  renderRow(record, record.features[index], { kind });
  expect(screen.getByLabelText(`Location: ${location}`).textContent).toBe(location);
  expect(screen.getByText(length)).toBeTruthy();
});

it.each([undefined, 'order(1..3,7..9)'])('shows full stored geometry or retained text %s', locationString => {
  const feature = { name: 'joined', type: 'gene', start: 0, end: 9, strand: 1 as const, segments: [{ start: 0, end: 3 }, { start: 6, end: 9 }], locationString };
  const { container } = renderRow({ id: 'r', name: 'r', sequence: 'ACGTACGTAC', features: [feature] }, feature);
  const text = locationString ?? 'join(1..3,7..9)';
  expect(screen.getByText(text).getAttribute('data-tip')).toBe(text);
  expect(container.textContent).toContain(text);
});
