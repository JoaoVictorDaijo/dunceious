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

import { pickTrackData, trackPosition, trackValueRange } from '../quantitativeTracks';
import { describe, it, expect } from 'vitest';
import { transposeCoordinates, transposeInterval, buildAlignedSegments, processTransposition } from '../coordinate';
import type { BioFeature, SeqRecord } from '../types';
import { parseLocation } from '@/src/core/genbank/locationParser';
import { assumedInitiationContext, assumedTranslation } from '../assumedTranslation';
import { extractCodingSequence } from '../sequence';
import { conceptualTranslation } from '../translation';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRecord(id: string, sequence: string, alignedSequence?: string): SeqRecord {
  return { id, name: id, sequence, features: [], alignedSequence };
}

// ---------------------------------------------------------------------------
// transposeCoordinates
// ---------------------------------------------------------------------------

describe('transposeCoordinates', () => {
  it('returns 0 for position 0 in a gapless sequence', () => {
    expect(transposeCoordinates(0, 'ACGT')).toBe(0);
  });

  it('maps correctly in a gapless sequence', () => {
    expect(transposeCoordinates(3, 'ACGT')).toBe(3);
  });

  it('accounts for leading gaps', () => {
    // '--ACGT': ungappedCount first equals 1 at aligned index 3 ('C')
    expect(transposeCoordinates(1, '--ACGT')).toBe(3);
  });

  it('accounts for internal gaps past the gap region', () => {
    // 'AC--GT': 4 non-gap chars; ungappedCount reaches 4 at aligned index 6
    expect(transposeCoordinates(4, 'AC--GT')).toBe(6);
  });

  it('returns alignedSeq.length when position equals sequence length', () => {
    expect(transposeCoordinates(4, 'ACGT')).toBe(4);
  });

  it('returns alignedSeq.length for a position beyond the sequence', () => {
    expect(transposeCoordinates(10, 'ACGT')).toBe(4);
  });

  it('returns 0 for an empty aligned sequence', () => {
    expect(transposeCoordinates(0, '')).toBe(0);
  });

  it('returns 0 for position 0 even in an all-gap aligned sequence', () => {
    // ungappedCount starts at 0 === originalPos(0), so index 0 is returned immediately
    expect(transposeCoordinates(0, '----')).toBe(0);
  });

  it('returns alignedSeq.length for position 1 in an all-gap aligned sequence', () => {
    // ungappedCount never reaches 1 → falls through to return length(4)
    expect(transposeCoordinates(1, '----')).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// buildAlignedSegments
// ---------------------------------------------------------------------------

describe('buildAlignedSegments', () => {
  it('returns a single segment when there are no internal gaps', () => {
    expect(buildAlignedSegments('ACGTACGT', 0, 4)).toEqual([{ start: 0, end: 4 }]);
  });

  it('returns two segments when there is an internal gap', () => {
    // 'AC--GT': positions 0-5; window [0,6)
    expect(buildAlignedSegments('AC--GT', 0, 6)).toEqual([
      { start: 0, end: 2 },
      { start: 4, end: 6 },
    ]);
  });

  it('returns an empty array for an all-gap window', () => {
    expect(buildAlignedSegments('----', 0, 4)).toEqual([]);
  });

  it('respects the window boundaries', () => {
    // 'ACGTACGT': only look at window [2,6)
    expect(buildAlignedSegments('ACGTACGT', 2, 6)).toEqual([{ start: 2, end: 6 }]);
  });

  it('handles trailing non-gap character properly', () => {
    // 'A-B': window [0,3): produces [0,1] and [2,3]
    expect(buildAlignedSegments('A-B', 0, 3)).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 3 },
    ]);
  });

});

// ---------------------------------------------------------------------------
// processTransposition
// ---------------------------------------------------------------------------

describe('processTransposition coordinate boundaries', () => {
  it.each([
    [0, 0], [1, 3], [2, 4], [3, 7], [4, 8],
    [5, 10], [-1, 10], [0.5, 10], [NaN, 10], [Infinity, 10],
  ])('maps boundary %s to %s across leading, internal and trailing gaps', (position, expected) => {
    const record = makeRecord('gapped', 'ACGT', '--AC--GT--');
    record.features = [{ type: 'gene', name: 'boundary', start: position, end: position, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0]).toMatchObject({ start: expected, end: expected });
  });

  it('maps zero and out-of-range boundaries in an all-gap alignment', () => {
    const record = makeRecord('gaps', 'AC', '----');
    record.features = [{ type: 'gene', name: 'g', start: 0, end: 2, strand: 1 }];
    expect(processTransposition([record])[0].features[0]).toMatchObject({
      start: 0, end: 4, segments: [],
    });
  });

  it('preserves wrap order and mixed segment strands through gaps', () => {
    const record = makeRecord('circular', 'ACGT', '--AC--GT--');
    record.isCircular = true;
    record.features = [{
      type: 'CDS', name: 'mixed', start: 3, end: 1, strand: -1,
      segments: [{ start: 3, end: 1, strand: -1 }, { start: 1, end: 2, strand: 1 }],
    }];
    expect(processTransposition([record])[0].features[0]).toMatchObject({
      start: 7, end: 3,
      segments: [
        { start: 2, end: 3, strand: -1 },
        { start: 7, end: 8, strand: -1 },
        { start: 3, end: 4, strand: 1 },
      ],
    });
    expect(record.features[0].segments).toEqual([
      { start: 3, end: 1, strand: -1 }, { start: 1, end: 2, strand: 1 },
    ]);
  });

  it('recomputes boundaries when the same record receives a different alignment', () => {
    const record = makeRecord('same-id', 'ACGT', '--ACGT');
    record.features = [{ type: 'gene', name: 'g', start: 1, end: 2, strand: 1 }];
    expect(processTransposition([record])[0].features[0]).toMatchObject({ start: 3, end: 4 });
    expect(processTransposition([{ ...record, alignedSequence: 'A-CGT' }])[0].features[0])
      .toMatchObject({ start: 2, end: 3 });
  });
});

describe('processTransposition', () => {
  it('returns record unchanged when alignedSequence is absent', () => {
    const record = makeRecord('r1', 'ACGTACGT');
    record.features = [{ type: 'gene', name: 'g1', start: 0, end: 4, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0].start).toBe(0);
    expect(result.features[0].end).toBe(4);
  });

  it('leaves coordinates unchanged for a gapless alignment', () => {
    const record = makeRecord('r1', 'ACGTACGT', 'ACGTACGT');
    record.features = [{ type: 'gene', name: 'g1', start: 0, end: 4, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0].start).toBe(0);
    expect(result.features[0].end).toBe(4);
  });

  it('shifts feature boundaries when leading gaps precede them', () => {
    const record = makeRecord('r1', 'ACGTACGT', '--ACGTACGT');
    record.features = [{ type: 'gene', name: 'g1', start: 0, end: 2, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0].start).toBe(2);
    expect(result.features[0].end).toBe(4);
  });

  it('preserves per-segment strand through a gapless transposition (trans-spliced CDS)', () => {
    const record = makeRecord('r1', 'ATGAAACCC', 'ATGAAACCC');
    record.features = [{
      type: 'CDS', name: 'x', start: 0, end: 9, strand: 1,
      segments: [{ start: 0, end: 3, strand: -1 }, { start: 6, end: 9, strand: 1 }],
    }];
    const [result] = processTransposition([record]);
    expect(result.features[0].segments!.map(s => s.strand)).toEqual([-1, 1]);
  });

  it('keeps a feature continuous across internal gaps', () => {
    const record = makeRecord('r1', 'ACGTACGT', 'AC--GTACGT');
    record.features = [{ type: 'gene', name: 'g1', start: 0, end: 4, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0].segments).toEqual([{ start: 0, end: 6 }]);
  });

  it('produces a single segment when no internal gaps exist in the feature range', () => {
    const record = makeRecord('r1', 'ACGT', 'ACGT----');
    record.features = [{ type: 'gene', name: 'g1', start: 0, end: 4, strand: 1 }];
    const [result] = processTransposition([record]);
    expect(result.features[0].segments).toEqual([{ start: 0, end: 4 }]);
  });

  it('handles wrap-around features (start > end) on circular sequences', () => {
    // Sequence of length 6, wrap-around feature: [4, 2)
    // Gapless alignment: start stays 4, end stays 2
    const record = makeRecord('r1', 'ACGTAC', 'ACGTAC');
    record.isCircular = true;
    record.features = [{ type: 'gene', name: 'wrap', start: 4, end: 2, strand: 1 }];
    const [result] = processTransposition([record]);
    // Overall start/end in aligned coords
    expect(result.features[0].start).toBe(4);
    expect(result.features[0].end).toBe(2);
    // segments cover [4,6) and [0,2)
    expect(result.features[0].segments).toEqual([
      { start: 4, end: 6 },
      { start: 0, end: 2 },
    ]);
  });

  it('returns empty features array unchanged', () => {
    const record = makeRecord('r1', 'ACGT', 'ACGT');
    const [result] = processTransposition([record]);
    expect(result.features).toEqual([]);
  });

  it('processes multiple records independently', () => {
    const r1 = makeRecord('r1', 'ACGT', '--ACGT');
    r1.features = [{ type: 'gene', name: 'g1', start: 0, end: 2, strand: 1 }];
    const r2 = makeRecord('r2', 'ACGT', 'ACGT');
    r2.features = [{ type: 'gene', name: 'g2', start: 0, end: 2, strand: 1 }];
    const [out1, out2] = processTransposition([r1, r2]);
    expect(out1.features[0].start).toBe(2);
    expect(out1.features[0].end).toBe(4);
    expect(out2.features[0].start).toBe(0);
    expect(out2.features[0].end).toBe(2);
  });
});


describe('continuous aligned parts', () => {
  it.each([
    [0, 4, 2, 8],
    [0, 2, 2, 4],
    [2, 4, 6, 8],
    [2, 3, 6, 7],
  ])('excludes flanking gaps for [%s, %s)', (start, end, alignedStart, alignedEnd) => {
    const record = makeRecord('r', 'ACGT', '--AC--GT--');
    record.features = [{ type: 'gene', name: 'g', start, end, strand: -1 }];
    expect(processTransposition([record])[0].features[0]).toMatchObject({
      start: alignedStart, end: alignedEnd, strand: -1,
      segments: [{ start: alignedStart, end: alignedEnd }],
    });
  });

  it('keeps one continuous segment per joined part and preserves strands', () => {
    const record = makeRecord('r', 'ACGTACGT', '--A-CG--TA-C--GT--');
    record.features = [{ type: 'CDS', name: 'joined', start: 0, end: 8, strand: 1,
      segments: [{ start: 0, end: 3, strand: -1 }, { start: 4, end: 8, strand: 1 }] }];
    expect(processTransposition([record])[0].features[0].segments).toEqual([
      { start: 2, end: 6, strand: -1 }, { start: 9, end: 16, strand: 1 },
    ]);
    expect(record.features[0].segments).toEqual([
      { start: 0, end: 3, strand: -1 }, { start: 4, end: 8, strand: 1 },
    ]);
  });

  it('splits only at the circular origin despite internal gaps in both parts', () => {
    const record = makeRecord('r', 'ACGTAC', '--A-CGT-A-C--');
    record.isCircular = true;
    record.features = [{ type: 'gene', name: 'wrap', start: 4, end: 2, strand: 1 }];
    expect(processTransposition([record])[0].features[0]).toMatchObject({
      start: 8, end: 5, segments: [{ start: 8, end: 11 }, { start: 2, end: 5 }],
    });
  });
});

describe('transposeInterval', () => {
  it.each([
    [0, 4, 2, 8], [0, 2, 2, 4], [2, 4, 6, 8], [3, 1, 7, 3],
    [0, 0, 0, 0], [2, 2, 4, 4], [4, 4, 8, 8], [4, 1, 8, 3],
    [-1, 2, 10, 4], [1, 5, 3, 10], [0.5, 2, 10, 4],
    [1, NaN, 3, 10], [NaN, 1, 10, 3], [Infinity, 1, 10, 3],
    [1, -Infinity, 3, 10], [1, 1.5, 3, 10],
  ])('maps [%s, %s) across flanking and internal gaps', (start, end, alignedStart, alignedEnd) => {
    expect(transposeInterval(start, end, '--AC--GT--'))
      .toEqual({ start: alignedStart, end: alignedEnd });
  });

  it.each([
    ['', 0, 1, 0, 0], ['', 0, 0, 0, 0],
    ['----', 0, 0, 0, 0], ['----', 0, 1, 0, 4], ['----', 1, 0, 4, 0],
    ['----', NaN, NaN, 4, 4],
  ])('maps an empty or all-gap alignment %s [%s, %s)', (aligned, start, end, alignedStart, alignedEnd) => {
    expect(transposeInterval(start, end, aligned)).toEqual({ start: alignedStart, end: alignedEnd });
  });

  it('matches the batch mapper for short alignments and exceptional endpoints', () => {
    const endpoints = [-Infinity, -1, -0.5, 0, 0.5, 1, 2, 3, 4, 5, Infinity, NaN];
    for (let mask = 0; mask < 32; mask++) {
      const aligned = Array.from({ length: 5 }, (_, i) => mask & (1 << i) ? 'A' : '-').join('');
      const record = makeRecord('parity', aligned.replaceAll('-', ''), aligned);
      record.features = endpoints.flatMap(start => endpoints.map(end => ({
        type: 'gene', name: 'interval', start, end, strand: 1 as const,
      })));
      const batch = processTransposition([record])[0].features;
      record.features.forEach((feature, index) => {
        expect(transposeInterval(feature.start, feature.end, aligned), `${aligned}: ${feature.start}, ${feature.end}`)
          .toEqual({ start: batch[index].start, end: batch[index].end });
      });
    }
  });
});

it('keeps source geometry, sites and reverse wrap evaluation order', () => {
  const feature: BioFeature = { name: 'wrap', type: 'gene', start: 8, end: 2, strand: -1, segments: [{ start: 8, end: 2, strand: -1 }] };
  const record: SeqRecord = { id: 'r', name: 'r', sequence: 'ACGTACGTGA', alignedSequence: 'AC-GTACGTGA', isCircular: true, features: [feature] };
  const [aligned] = processTransposition([record]);
  expect(aligned.features[0].segments).toEqual([{ start: 0, end: 2, strand: -1 }, { start: 9, end: 11, strand: -1 }]);
  expect(aligned.features[0].biological).toEqual({ start: 8, end: 2, strand: -1, segments: feature.segments });
  const sites = { ...feature, start: 3, end: 6, segments: [{ start: 3, end: 3 }, { start: 6, end: 6 }] };
  expect(processTransposition([{ ...record, features: [sites] }])[0].features[0].segments).toEqual([{ start: 4, end: 4 }, { start: 7, end: 7 }]);
  expect(processTransposition([{ ...record, alignedSequence: undefined, features: [{ ...feature, biological: { start: 0, end: 1, strand: 1 } }] }])[0].features[0]).not.toHaveProperty('biological');
});


describe('quantitative display mapping', () => {
  // Independent inverse indices: each biological residue owns one non-gap column.
  function oracle(aligned: string, start: number, end: number) {
    const columns: number[] = [];
    let residue = 0;
    for (let column = 0; column < aligned.length; column++) {
      if (aligned[column] === '-') continue;
      if (residue >= start && residue < end) columns.push(column);
      residue++;
    }
    const pieces: { start: number; end: number }[] = [];
    for (const column of columns) {
      const last = pieces[pieces.length - 1];
      if (last && last.end === column) last.end++;
      else pieces.push({ start: column, end: column + 1 });
    }
    return pieces;
  }

  it.each(['--ACGT', 'AC--GT', '--AC--GT--', 'ACGT'])('maps runs without mutating stored tracks: %s', aligned => {
    const track = { id: 'q', name: 'q', data: [{ start: 0, end: 4, value: 2 }, { start: 3, end: 4, value: 8 }, { start: 0, end: 1, value: 3 }] };
    const source = { id: 'r', name: 'r', sequence: 'ACGT', alignedSequence: aligned, features: [], tracks: [track] };
    const [record] = processTransposition([source]);
    expect(record.tracks![0]).toBe(track);
    const display = record.displayTracks![0];
    for (const [index, datum] of track.data.entries()) {
      const pieces = oracle(aligned, datum.start, datum.end);
      for (const piece of pieces) {
        const picked = pickTrackData(display, piece.start).find(p => p.source.index === index)!;
        expect({ start: picked.start, end: picked.end }).toEqual(piece);
        expect(picked.source).toEqual({ start: datum.start, end: datum.end, index });
      }
    }
    for (let column = 0; column < aligned.length; column++) {
      if (aligned[column] === '-') expect(pickTrackData(display, column)).toEqual([]);
    }
  });

  it('places an unaligned track identically, including fractional pointer positions', () => {
    const [record] = processTransposition([{ id: 'r', name: 'r', sequence: 'ACGT', features: [], tracks: [{ id: 'q', name: 'q', data: [{ start: 0, end: 1, value: 2 }] }] }]);
    expect(pickTrackData(record.displayTracks![0], 0.9)[0]).toMatchObject({ start: 0, end: 1, envelope: { start: 0, end: 1 } });
    expect(trackPosition(record.displayTracks![0], 0.9)).toBe(0);
  });

  it('refuses invalid, out-of-range and empty intervals in precedence order without clamping', () => {
    const data = [[1,99,2], [2,2,2], [3,1,2], [-1,-1,2], [0.5,0.5,2], [1,1,Infinity], [9,9,2], [0,1,7]].map(([start,end,value]) => ({start,end,value}));
    const [record] = processTransposition([{ id: 'r', name: 'r', sequence: 'ACGT', alignedSequence: 'ACGT--', features: [], tracks: [{ id: 'q', name: 'q', data }] }]);
    const display = record.displayTracks![0];
    expect(display.placed).toEqual([7]);
    expect(display.unplaced.map(p => p.reason)).toEqual(['out-of-range','empty','invalid','invalid','invalid','invalid','out-of-range']);
    expect(trackValueRange(display)).toEqual({ min: 0, max: 7 });
  });

  it('ignores strand and topology and keeps empty tracks empty', () => {
    for (const isCircular of [true, false]) {
      const [record] = processTransposition([{ id: 'r', name: 'r', sequence: 'ACGT', alignedSequence: 'AC--GT', isCircular, features: [{ type: 'gene', name: 'reverse', start: 0, end: 4, strand: -1 }], tracks: [{ id: 'q', name: 'q', data: [{ start: 0, end: 4, value: 2 }, { start: 3, end: 1, value: 4 }] }, { id: 'empty', name: 'empty', data: [] }] }]);
      expect(pickTrackData(record.displayTracks![0], 4)[0]).toMatchObject(oracle('AC--GT', 0, 4)[1]);
      expect(record.displayTracks![0].unplaced).toEqual([{ index: 1, reason: 'invalid' }]);
      expect(pickTrackData(record.displayTracks![1], 0)).toEqual([]);
    }
  });
});

// INSDC FT 11.4 §3.4.2.1: `<` and `>` belong to an interval end, so moving that interval into
// alignment columns must keep them. Expected residues are read from NCBI gc.prt by hand.
describe('processTransposition keeps partial-end markers', () => {
  const cds = (sequence: string, alignedSequence: string, locationString: string, transl_table: string): SeqRecord => {
    const { strand, segments } = parseLocation(locationString);
    const record = makeRecord('r', sequence, alignedSequence);
    record.moleculeType = 'dna';
    record.features = [{ type: 'CDS', name: 'c', start: 0, end: sequence.length, strand, segments, locationString, metadata: { transl_table } }];
    return record;
  };

  it('reads codon 1 of a 5′-partial CDS as an ordinary codon in the table-1 assumed view', () => {
    // NCBI translates codon 1 as an initiator only at a complete 5′ end (TRANS-1); table 1 TTG = L.
    // Table 99 is not an NCBI code, so the viewer draws the table-1 assumed view.
    const [aligned] = processTransposition([cds('TTGAAACCC', 'TT-GAAACCC', '<1..9', '99')]);
    const feature = aligned.features[0];
    expect(feature.segments).toEqual([{ start: 0, end: 10, partialStart: true }]);
    expect(assumedInitiationContext(feature)).toBe(false);
    const { codingSeq } = extractCodingSequence(feature, aligned.alignedSequence!, { isCircular: false, biologicalLength: 9 });
    expect(codingSeq).toBe('TTGAAACCC');
    expect(assumedTranslation(feature, codingSeq)?.residues).toBe('LKP');
  });

  it('keeps the last codon of a 3′-partial reverse-strand CDS as a residue', () => {
    // complement(<1..9): the `<` is the 3′ end. Table 31 TAA is E inside a CDS and a stop only at a
    // complete 3′ end (gc.prt sncbieaa; TRANS-1), so the product is MKE, not MK.
    const [aligned] = processTransposition([cds('TTATTTCAT', 'TTA-TTTCAT', 'complement(<1..9)', '31')]);
    const feature = aligned.features[0];
    expect(feature.segments).toEqual([{ start: 0, end: 10, partialStart: true }]);
    const translation = conceptualTranslation(feature, { sequence: aligned.alignedSequence!, isCircular: false, moleculeType: 'dna', biologicalLength: 9 });
    expect(translation.status === 'ok' && translation.residues).toBe('MKE');
  });

  it('keeps the 3′ marker of a minus-strand origin crossing on the piece read last', () => {
    // complement(<10..6) on a 12-base circle reads 6..1 then 12..10: ATGAAA + TAA. The `<` on base 10
    // is the 3′ end, so table 31 TAA stays E (TRANS-1) and the product is MKE.
    const record = makeRecord('r', 'TTTCATGGGTTA', 'TTT-CATGGGTT-A');
    record.isCircular = true;
    record.moleculeType = 'dna';
    record.features = [{ type: 'CDS', name: 'c', start: 9, end: 6, strand: -1, segments: [{ start: 9, end: 6, strand: -1, partialStart: true }], metadata: { transl_table: '31' } }];
    const [aligned] = processTransposition([record]);
    const feature = aligned.features[0];
    expect(feature.segments).toEqual([{ start: 0, end: 7, strand: -1 }, { start: 10, end: 14, strand: -1, partialStart: true }]);
    const translation = conceptualTranslation(feature, { sequence: aligned.alignedSequence!, isCircular: true, moleculeType: 'dna', biologicalLength: 12 });
    expect(translation.status === 'ok' && translation.residues).toBe('MKE');
  });

  it('keeps markers on the outer ends of a join and leaves its inner ends complete', () => {
    const [aligned] = processTransposition([cds('ATGAAACCC', 'A-TGAA-ACCC', 'join(<1..3,5..>9)', '1')]);
    expect(aligned.features[0].segments).toEqual([{ start: 0, end: 4, partialStart: true }, { start: 5, end: 11, partialEnd: true }]);
  });

  it('puts each marker of an origin-crossing interval on the piece that carries that end', () => {
    const record = makeRecord('r', 'AAACTAACCATG', 'AA-ACTAACC-ATG');
    record.isCircular = true;
    record.features = [{ type: 'misc_feature', name: 'w', start: 9, end: 3, strand: 1, segments: [{ start: 9, end: 3, partialStart: true, partialEnd: true }] }];
    expect(processTransposition([record])[0].features[0].segments).toEqual([
      { start: 11, end: 14, partialStart: true },
      { start: 0, end: 4, partialEnd: true },
    ]);
  });
});
