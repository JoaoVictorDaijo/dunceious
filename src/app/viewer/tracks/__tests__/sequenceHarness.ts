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

import { scaleLinear } from 'd3';
import type { BioFeature, SeqRecord } from '@/src/domain/bio/types';
import { assignTranslationLanes } from '../../cds';
import type { SequenceTrackProps } from '../SequenceTrack';

export const ZOOM = 20;

export function sequenceProps(seq: string, features: BioFeature[], padding = 0, moleculeType?: SeqRecord['moleculeType']): SequenceTrackProps {
  return {
    seq, moleculeType: 'dna', features,
    xScale: scaleLinear().domain([0, seq.length]).range([0, seq.length * ZOOM]),
    viewportWidth: seq.length * ZOOM + padding, zoomLevel: ZOOM, scrollX: 0,
    y: 100, showTranslation: true, translationLanes: assignTranslationLanes(features, seq, moleculeType),
    searchResults: [], allSearchResults: [], currentSearchIdx: -1,
  };
}
