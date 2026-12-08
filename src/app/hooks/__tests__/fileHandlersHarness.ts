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

import { vi } from 'vitest';
import { DEFAULT_ALIGNMENT_COMPARISON } from '@/src/app/logic/alignmentComparison';
import { useFileHandlers, type ProjectSetters } from '../useFileHandlers';

export const viewport = {
  showAnnotations: true, showTranslation: false, showConservation: false,
  alignmentComparison: DEFAULT_ALIGNMENT_COMPARISON,
};

export function projectSetters() {
  return {
    setRecords: vi.fn(), setFeatureColors: vi.fn(), setActiveSelection: vi.fn(), setShowAnnotations: vi.fn(),
    setShowTranslation: vi.fn(), setShowConservation: vi.fn(), setAlignmentComparison: vi.fn(), setIsProcessing: vi.fn(),
  } satisfies ProjectSetters;
}

type Args = Parameters<typeof useFileHandlers>;
export function useFileHandlersFixture({
  bioRef = { current: null }, records, selection = null, colors = {}, settings = viewport,
  setters = projectSetters(), log, locked, imports,
}: {
  bioRef?: Args[0]; records: Args[1]; selection?: Args[2]; colors?: Args[3]; settings?: Args[4];
  setters?: Args[5]; log: Args[6]; locked?: Args[7]; imports?: Args[8];
}) {
  return useFileHandlers(bioRef, records, selection, colors, settings, setters, log, locked, imports);
}
