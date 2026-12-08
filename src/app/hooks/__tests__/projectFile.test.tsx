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
import { it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@/src/app/testing/renderHarness';
import { projectSetters, useFileHandlersFixture } from './fileHandlersHarness';
import { DEFAULT_ALIGNMENT_COMPARISON, type AlignmentComparisonSettings } from '@/src/app/logic/alignmentComparison';
import { downloadBlob } from '@/src/app/lib/download';
import type { SeqRecord } from '@/src/domain/bio/types';

vi.mock('@/src/app/lib/download', () => ({ downloadBlob: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

function setup(text: string, alignmentComparison: AlignmentComparisonSettings = DEFAULT_ALIGNMENT_COMPARISON) {
  const log = vi.fn();
  const setters = projectSetters();
  const record: SeqRecord = { id: 'a', name: 'a', sequence: 'ACGT', features: [], importedFrom: 'a.fa', fileDetails: {}, label: 'sample' };
  const hook = renderHook(() => useFileHandlersFixture({
    records: [record], colors: { gene: '#abc' }, setters, log,
    settings: { showAnnotations: false, showTranslation: false, showConservation: true, alignmentComparison },
    imports: { requestBio: vi.fn(), getRecords: () => [record], readText: async () => text },
  }));
  return { ...hook, setters, log, record };
}

const project = {
  format: 2, records: [{ id: 'a', name: 'a', sequence: 'ACGT', features: [] }],
  featureColors: {}, showAnnotations: true, showTranslation: false, showConservation: false,
};

async function openProject(subject: ReturnType<typeof setup>) {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await act(async () => { await subject.result.current.handleDroppedFiles([new File([], 'workspace.json')]); });
}

it('saves format 2 and restores the same record fields and false toggles', async () => {
  vi.spyOn(window, 'prompt').mockReturnValue('Saved project');
  const comparison: AlignmentComparisonSettings = { referenceId: 'a', highlight: 'disagreements', matchDots: false };
  const saved = setup('', comparison);
  let fileName: string | null = null;
  act(() => { fileName = saved.result.current.exportProjectJson(); });
  expect(fileName).toBe('Saved_project.json');
  expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe('Saved_project.json');
  const text = vi.mocked(downloadBlob).mock.calls[0][0] as string;
  expect(JSON.parse(text)).toMatchObject({ format: 2, records: [saved.record] });
  const restored = setup(text);
  await openProject(restored);
  expect(restored.setters.setRecords).toHaveBeenCalledWith([{ ...saved.record, visible: true }]);
  expect(restored.setters.setFeatureColors).toHaveBeenCalledWith({ gene: '#abc' });
  expect(restored.setters.setActiveSelection).toHaveBeenCalledWith(null);
  expect(restored.setters.setShowAnnotations).toHaveBeenCalledWith(false);
  expect(restored.setters.setShowTranslation).toHaveBeenCalledWith(false);
  expect(restored.setters.setShowConservation).toHaveBeenCalledWith(true);
  expect(restored.setters.setAlignmentComparison).toHaveBeenCalledWith(comparison);
});

it('opens a project saved before reference comparison with comparison off', async () => {
  const subject = setup(JSON.stringify(project));
  await openProject(subject);
  expect(subject.setters.setAlignmentComparison).toHaveBeenCalledWith(DEFAULT_ALIGNMENT_COMPARISON);
});

it.each([
  ['malformed comparison', { ...project, alignmentComparison: { referenceId: null, highlight: 'everything', matchDots: true } },
    'This project file contains invalid workspace data.'],
  ['earlier format', { records: [{ id: 'old' }], featureColors: { gene: '#fff' } },
    "This project was saved by an earlier version of Dunceious and can't be opened."],
  ['malformed feature', { ...project, records: [{ ...project.records[0],
    features: [{ type: 'gene', name: 'g', start: 0, end: 4, strand: 1, locationString: {} }] }] },
    'This project file contains invalid workspace data.'],
])('refuses a project with %s without replacing workspace state', async (_name, input, message) => {
  const subject = setup(JSON.stringify(input));
  await openProject(subject);
  expect(subject.log).toHaveBeenCalledWith(message);
  for (const [key, setter] of Object.entries(subject.setters)) if (key !== 'setIsProcessing') expect(setter).not.toHaveBeenCalled();
});

it('reports a cancelled save as null without downloading', () => {
  vi.spyOn(window, 'prompt').mockReturnValue(null);
  vi.mocked(downloadBlob).mockClear();
  const subject = setup('');
  let fileName: string | null = 'unset';
  act(() => { fileName = subject.result.current.exportProjectJson(); });
  expect(fileName).toBeNull();
  expect(downloadBlob).not.toHaveBeenCalled();
});
