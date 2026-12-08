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

import { featureEnvelope } from '@/src/domain/bio/featureEnvelope';
import { projectGffRange } from '@/src/domain/bio/featureParts';
import { isCds } from '@/src/domain/bio/translation';
import type { BioFeature, FeatureSegment } from '@/src/domain/bio/types';
import { phaseAfter } from './gff3Rows';

export function phaseState(feature: BioFeature, segments: FeatureSegment[]): string {
  return JSON.stringify([feature.start, feature.end, feature.strand, segments, feature.metadata?.codon_start]);
}

/** A GFF3 row the origin split cannot read: a refusal at attachment, a row error in `parseGFF3`. */
export class GffCrossingError extends Error {
  override name = 'GffCrossingError';
}

/**
 * GFF3 1.26 columns 4-5: a row crossing the origin of a circular landmark ends at its end plus
 * the landmark length. Returns its two origin-side intervals, which keep the row's `<`/`>` bounds
 * and NCBI ranges, with each piece's strand-relative phase. A row may cover at most one turn, so
 * `end - length` is at most `start`; at equality the row covers the whole molecule.
 */
export function splitExtendedRow(row: Pick<BioFeature, 'type' | 'strand' | 'name'>, original: FeatureSegment, phase: string | undefined, length: number) {
  if (original.start >= length || original.end - length > original.start) {
    throw new GffCrossingError(`${row.name} has a row ${original.start + 1}..${original.end} that is not one crossing of the origin of the ${length}-base landmark.`);
  }
  const first: FeatureSegment = { start: original.start, end: length };
  const last: FeatureSegment = { start: 0, end: original.end - length };
  const segments = [first, last];
  if (original.partialStart) first.partialStart = true;
  if (original.partialEnd) last.partialEnd = true;
  if (original.gffStartRange) {
    first.gffStartRange = projectGffRange(original.gffStartRange, first.start, 0, first)
      ?? { boundary: first.start, limit: original.gffStartRange.limit, lostAtOriginSplit: true };
  }
  if (original.gffEndRange) {
    last.gffEndRange = projectGffRange(original.gffEndRange, last.end + length, -length, last)
      ?? { boundary: last.end, limit: original.gffEndRange.limit, lostAtOriginSplit: true };
  }
  const codonStart = /^[012]$/.test(phase ?? '') ? String(Number(phase) + 1) : '1';
  const framed: BioFeature = { type: row.type, name: '', strand: row.strand, start: first.start, end: last.end, metadata: { codon_start: codonStart } };
  return { segments, phases: partPhases(framed, segments) };
}

/**
 * The first row in evaluation order supplies `codon_start`: the last phase for a minus feature
 * without per-part strands, else the first. Also records the geometry the phases belong to.
 */
export function finishCdsPhases(feature: BioFeature): void {
  if (!isCds(feature)) return;
  const phases: string[] = JSON.parse(feature.metadata!._gffPhases!);
  const reverse = feature.strand === -1 && !feature.segments?.some(part => part.strand !== undefined);
  const phase = phases[reverse ? phases.length - 1 : 0];
  if (/^[012]$/.test(phase)) feature.metadata!.codon_start = String(Number(phase) + 1);
  feature.metadata!._gffPhaseState = phaseState(feature, feature.segments!);
}

/**
 * Reads each row that ends past a circular record's length as crossing the origin, as the declared
 * path in `parseGFF3` does, for files that do not declare the landmark circular. Returns undefined
 * when no row extends. Throws `GffCrossingError` when a row starts past the end or covers more
 * than one turn, or when `insdc_written_order` or `insdc_remote` would have to be read across the
 * origin.
 */
export function wrapExtendedRows(feature: BioFeature, length: number): BioFeature | undefined {
  const parts = feature.segments ?? [];
  if (!parts.some(part => part.end > length)) return undefined;
  if (feature.writtenOrder || feature.remoteParts?.length) {
    throw new GffCrossingError(`${feature.name} ends past the sequence end, and its Dunceious ordering attributes (insdc_written_order, insdc_remote) can be read only when a whole-length landmark row declares Is_circular=true.`);
  }
  const metadata = feature.metadata ?? {};
  const phases: string[] = JSON.parse(metadata._gffPhases ?? '[]');
  const segments: FeatureSegment[] = [];
  const nextPhases: string[] = [];
  parts.forEach((part, i) => {
    if (part.end <= length) {
      segments.push(part);
      nextPhases.push(phases[i] ?? '.');
      return;
    }
    const split = splitExtendedRow({ type: feature.type, name: feature.name, strand: part.strand ?? feature.strand }, part, phases[i], length);
    const pieces = part.strand === undefined ? split.segments : split.segments.map(piece => ({ ...piece, strand: part.strand }));
    if (part.strand === -1) {
      pieces.reverse();
      split.phases.reverse();
    }
    segments.push(...pieces);
    nextPhases.push(...split.phases);
  });
  const wrapped: BioFeature = { ...feature, segments, metadata: { ...metadata, _gffPhases: JSON.stringify(nextPhases) } };
  // Like the declared path, a written insdc_parent_strand wins; otherwise both pieces of a split
  // row count in the strand majority.
  if (parts.some(part => part.strand !== undefined) && metadata._gffParentStrand === undefined) {
    wrapped.strand = majorityStrand(segments);
  }
  // Two pieces are never a between-base site.
  delete wrapped.betweenBases;
  wrapped.operator ??= 'join';
  Object.assign(wrapped, featureEnvelope(wrapped, { length, isCircular: true }));
  finishCdsPhases(wrapped);
  return wrapped;
}

export function partPhases(feature: BioFeature, segments: FeatureSegment[]): string[] {
  if (!isCds(feature)) return segments.map(() => '.');
  const imported = feature.metadata?._gffPhases;
  const legacy = !feature.metadata?._gffPhaseState && feature.metadata?.codon_start === undefined;
  if (imported && (legacy || feature.metadata?._gffPhaseState === phaseState(feature, segments))) {
    try {
      const phases: unknown = JSON.parse(imported);
      if (Array.isArray(phases) && phases.length === segments.length && phases.every(p => /^[012]$/.test(String(p)))) {
        return phases.map(String);
      }
    } catch {
      // Invalid imported phase data falls back to the feature's reading frame.
    }
  }

  const initial = legacy && /^[012]$/.test(feature.metadata?.phase ?? '') ? Number(feature.metadata!.phase) : 0;
  let phase = Math.max(0, Math.min(2, Number(feature.metadata?.codon_start ?? initial + 1) - 1));
  if (!Number.isInteger(phase)) phase = 0;
  const result = segments.map(() => '0');
  const order = segments.map((_, i) => i);
  if (feature.strand === -1 && !segments.some(segment => segment.strand !== undefined)) order.reverse();
  for (const index of order) {
    result[index] = String(phase);
    const length = segments[index].end - segments[index].start;
    phase = phaseAfter(phase, length);
  }
  return result;
}

/** Dunceious shares this feature-level fallback with the GenBank reader; local intervals govern sequence orientation. */
export function majorityStrand(parts: FeatureSegment[]): 1 | -1 {
  return parts.filter(part => part.strand === -1).length > parts.length / 2 ? -1 : 1;
}
