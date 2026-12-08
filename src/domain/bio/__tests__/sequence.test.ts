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

import { processTransposition } from '../coordinate';
import { parseLocation } from '@/src/core/genbank/locationParser';
import { describe, it, expect } from 'vitest';
import {
  reverseComplement,
  translateSequence,
  extractCodingSequence,
  extractFeatureSequence,
  detectEarlyStop,
  isFeatureBroken,
  detectMoleculeType,
  classifyLocusMoleculeType,
  removeGapsWithMap,
  mapUngappedRangeToAligned,
  getOriginalPos,
  alignedToOriginalPositions,
  PROTEIN_ONLY_RESIDUES,
  isProteinSession,
} from '../sequence';

describe('reverseComplement', () => {
  it('reverse-complements a simple DNA sequence', () => {
    expect(reverseComplement('ATCG')).toBe('CGAT');
  });
  it('maps N to N and preserves gap characters', () => {
    expect(reverseComplement('N')).toBe('N');
    expect(reverseComplement('A-T')).toBe('A-T');
  });
  it('preserves lowercase', () => {
    expect(reverseComplement('atcg')).toBe('cgat');
  });
  it('is its own inverse', () => {
    expect(reverseComplement(reverseComplement('AATTCCGG'))).toBe('AATTCCGG');
  });
  it('complements RNA uracil to adenine (U pairs like T)', () => {
    expect(reverseComplement('AUGC')).toBe('GCAT');
    expect(reverseComplement('U')).toBe('A');
    expect(reverseComplement('u')).toBe('a');
  });
});

describe('translateSequence', () => {
  it('translates whole codons and stops', () => {
    expect(translateSequence('ATGTAA')).toBe('M_');
  });
  it('ignores a trailing partial codon', () => {
    expect(translateSequence('ATGA')).toBe('M');
  });
  it('claims no amino acid for ambiguity codes, invalid symbols or gap-bearing codons', () => {
    for (const symbol of 'RYSWKMBDHVN-!') {
      expect(translateSequence(`ATG${symbol}AAGAG`), symbol).toBe('M?E');
    }
    expect(translateSequence('GCN')).toBe('?');
  });

  it('does not create residues for empty input or incomplete codons', () => {
    for (const seq of ['', 'A', 'AU']) expect(translateSequence(seq), seq).toBe('');
    expect(translateSequence('AUGAU')).toBe('M');
  });

  it('normalizes lowercase RNA without changing codon boundaries', () => {
    expect(translateSequence('augugagag', 4)).toBe('MWE');
    expect(detectEarlyStop('auguaggag')).toBe(true);
    expect(detectEarlyStop('augugagag', 4)).toBe(false);
  });
  it('uses the vertebrate-mitochondrial code (table 2) when requested', () => {
    // Table 2 reassigns TGA→Trp, ATA→Met, AGA/AGG→Stop.
    expect(translateSequence('TGA', 2)).toBe('W');
    expect(translateSequence('ATA', 2)).toBe('M');
    expect(translateSequence('AGA', 2)).toBe('_');
    expect(translateSequence('AGG', 2)).toBe('_');
  });
  it('leaves the standard code (table 1) unchanged and treats table 11 as standard', () => {
    expect(translateSequence('TGA')).toBe('_');
    expect(translateSequence('ATA')).toBe('I');
    expect(translateSequence('TGA', 11)).toBe('_'); // plastid/bacterial: standard internal codons
  });
});

describe('extractCodingSequence', () => {
  it.each([
    [
      'extracts a forward single-segment CDS',
      { strand: 1, start: 0, end: 3 }, 'ATGCCC', 'ATG', [0, 1, 2],
    ],
    [
      'reverse-complements a minus-strand CDS and reverses the indices',
      { strand: -1, start: 0, end: 3 }, 'ATGCCC', 'CAT', [2, 1, 0],
    ],
    [
      'splits a circular wrap-around (start > end) at the origin',
      { strand: 1, start: 4, end: 2 }, 'GGTTAA', 'AAGG', [4, 5, 0, 1],
    ],
    [
      'skips gap characters',
      { strand: 1, start: 0, end: 5 }, 'AT-GC', 'ATGC', [0, 1, 3, 4],
    ],
  ] as const)('%s', (_label, feature, sequence, expectedCoding, expectedIndices) => {
    const { codingSeq, alignedIndices } = extractCodingSequence(feature, sequence);
    expect(codingSeq).toBe(expectedCoding);
    expect(alignedIndices).toEqual(expectedIndices);
  });
});

describe('detectEarlyStop', () => {
  it.each([
    ['is false when there is no internal stop', 'ATGCCCGAG', false],
    ['is false for a normal terminal stop', 'ATGCCCTAA', false],
    ['is true for an internal stop before the last codon', 'ATGTAGGAG', true],
  ] as const)('%s', (_label, sequence, expected) => {
    expect(detectEarlyStop(sequence)).toBe(expected);
  });

  it('honours the genetic-code table when detecting internal stops', () => {
    // TGG TGA AAA: internal TGA is a stop under the standard code but Trp under table 2.
    expect(detectEarlyStop('TGGTGAAAA')).toBe(true);
    expect(detectEarlyStop('TGGTGAAAA', 2)).toBe(false);
  });
});

describe('detectMoleculeType (canonical alphabet)', () => {
  it('classifies a pure ACGT sequence as dna', () => {
    expect(detectMoleculeType('ACGTACGT')).toBe('dna');
  });
  it('classifies a U-bearing non-protein sequence as rna', () => {
    expect(detectMoleculeType('ACGU')).toBe('rna');
    expect(detectMoleculeType('acgu')).toBe('rna');
  });
  it('classifies a sequence with a protein-only residue as protein', () => {
    expect(detectMoleculeType('ACGTL')).toBe('protein'); // L never occurs in the nucleotide alphabet
    expect(detectMoleculeType('MKLEP')).toBe('protein'); // realistic peptide
  });
  it('lets a protein-only residue win over the U/rna signal', () => {
    expect(detectMoleculeType('ACGUL')).toBe('protein');
  });
  it('treats nucleotide ambiguity codes (R Y S W K M B D H V N) as dna', () => {
    expect(detectMoleculeType('ACGTRYSWKMBDHVN')).toBe('dna');
  });
  it('treats a nucleotide-overlapping "protein" (MKV) as dna', () => {
    expect(detectMoleculeType('MKV')).toBe('dna');
  });
  it('classifies protein-only ambiguity codes (X J O Z) as protein', () => {
    expect(detectMoleculeType('ACGTX')).toBe('protein');
    expect(detectMoleculeType('ACGTZ')).toBe('protein');
  });
  it('treats an empty sequence as dna', () => {
    expect(detectMoleculeType('')).toBe('dna');
  });
  it('exposes the documented alphabet constant', () => {
    expect(PROTEIN_ONLY_RESIDUES).toBe('EFIJLOPQXZ*');
  });
});

describe('classifyLocusMoleculeType', () => {
  it.each([
    ['classifies an "aa" LOCUS as protein', 'LOCUS  P1  100 aa  linear  UNK 01-JAN-2020', 'protein'],
    ['classifies an RNA molecule token as rna', 'LOCUS  R1  100 bp  mRNA  linear', 'rna'],
    ['classifies a bp/DNA LOCUS as dna', 'LOCUS  D1  100 bp  DNA  linear', 'dna'],
    // GenBank 274.0 §3.4.4.1–2 uses the declared molecule field independently of the identifier.
    ['uses declared DNA when the LOCUS identifier contains RNA', 'LOCUS  mRNA_like  100 bp  DNA  linear', 'dna'],
  ] as const)('%s', (_label, locus, expected) => {
    expect(classifyLocusMoleculeType(locus)).toBe(expected);
  });
});

describe('removeGapsWithMap', () => {
  it('maps ungapped indices back to aligned positions', () => {
    expect(removeGapsWithMap('A-C--G')).toEqual({ ungapped: 'ACG', map: [0, 2, 5] });
  });
  it('returns empties for an all-gap or empty sequence', () => {
    expect(removeGapsWithMap('----')).toEqual({ ungapped: '', map: [] });
    expect(removeGapsWithMap('')).toEqual({ ungapped: '', map: [] });
  });
});

describe('mapUngappedRangeToAligned', () => {
  it('returns {0,0} for an empty map', () => {
    expect(mapUngappedRangeToAligned([], 0, 4)).toEqual({ start: 0, end: 0 });
  });
  it('maps a mid-range and clamps out-of-range ends', () => {
    const map = [0, 2, 4, 5, 6, 7];
    expect(mapUngappedRangeToAligned(map, 1, 3)).toEqual({ start: 2, end: 5 });
    // Out-of-range: safeStart clamps to map.length-1 (=5) → map[5]=7, end=map[5]+1=8.
    expect(mapUngappedRangeToAligned(map, 10, 20)).toEqual({ start: 7, end: 8 });
  });
  it('clamps a negative start up to 0', () => {
    // start=-5→0, end=2 → alignedStart=map[0]=0, alignedEnd=map[1]+1=3
    const map = [0, 2, 4, 5, 6, 7];
    expect(mapUngappedRangeToAligned(map, -5, 2)).toEqual({ start: 0, end: 3 });
  });
  it('handles a single-element map', () => {
    expect(mapUngappedRangeToAligned([5], 0, 1)).toEqual({ start: 5, end: 6 });
  });
  it('floors a degenerate/inverted range (start >= end) to a single-position span', () => {
    // safeEndExclusive is floored to safeStart+1, so a zero-width/inverted
    // request still yields a single-position aligned span.
    const map = [0, 2, 4, 5, 6, 7];
    expect(mapUngappedRangeToAligned(map, 2, 2)).toEqual({ start: 4, end: 5 });
    expect(mapUngappedRangeToAligned(map, 3, 1)).toEqual({ start: 5, end: 6 });
  });
});

describe('getOriginalPos', () => {
  it('counts non-gap characters up to the aligned position', () => {
    expect(getOriginalPos('ACGT', 4)).toBe(4);
    expect(getOriginalPos('--AC', 4)).toBe(2);
    expect(getOriginalPos('A-C-G', 5)).toBe(3);
  });
  it('clamps an aligned position beyond the sequence length', () => {
    expect(getOriginalPos('ACGT', 100)).toBe(4);
  });
});

describe('isProteinSession', () => {
  it.each<[label: string, records: Parameters<typeof isProteinSession>[0], expected: boolean]>([
    ['is true when any record is protein', [{ moleculeType: 'dna' }, { moleculeType: 'protein' }], true],
    ['is false when no record is protein', [{ moleculeType: 'dna' }, { moleculeType: 'rna' }], false],
    ['is false for an empty session', [], false],
  ])('%s', (_label, records, expected) => {
    expect(isProteinSession(records)).toBe(expected);
  });
});

describe('translation across continuous aligned CDS parts', () => {
  it.each([
    { strand: 1 as const, seq: '--A-TG-AAA-TAA--', coding: 'ATGAAATAA', indices: [2, 4, 5, 7, 8, 9, 11, 12, 13] },
    { strand: -1 as const, seq: '--T-TA-TTT-CAT--', coding: 'ATGAAATAA', indices: [13, 12, 11, 9, 8, 7, 5, 4, 2] },
  ])('preserves translation and real-base indices on strand $strand', ({ strand, seq, coding, indices }) => {
    const feature = { start: 2, end: 14, strand, segments: [{ start: 2, end: 14 }] };
    const result = extractCodingSequence(feature, seq);
    expect(result).toEqual({ codingSeq: coding, alignedIndices: indices });
    expect(translateSequence(result.codingSeq)).toBe('MK_');
    expect(isFeatureBroken({}, result.codingSeq)).toBe(false);
    expect(extractCodingSequence({ ...feature, metadata: { codon_start: '2' } }, seq)).toEqual({
      codingSeq: 'TGAAATAA', alignedIndices: indices.slice(1),
    });
  });

  it('skips gaps before orienting mixed-strand parts and applying codon_start', () => {
    const result = extractCodingSequence({ start: 0, end: 12, strand: 1,
      segments: [{ start: 0, end: 5, strand: -1 }, { start: 7, end: 12, strand: 1 }],
      metadata: { codon_start: '2' },
    }, 'C-A-T--A-A-A');
    expect(result).toEqual({ codingSeq: 'TGAAA', alignedIndices: [2, 0, 7, 9, 11], baseStrands: [-1, -1, 1, 1, 1] });
  });

  it('still identifies an internal stop after removing gaps', () => {
    const result = extractCodingSequence({ start: 0, end: 12, strand: 1 }, 'AT-GT-AG-GAG');
    expect(result.codingSeq).toBe('ATGTAGGAG');
    expect(isFeatureBroken({}, result.codingSeq)).toBe(true);
  });
});

describe('alignedToOriginalPositions', () => {
  it('maps every column to the biological index getOriginalPos gives it, in one pass', () => {
    const seq = '--A-TG-AAA-TAA--';
    const positions = alignedToOriginalPositions(seq);
    expect(positions.length).toBe(seq.length + 1);
    // A, T, G, A, A, A, T, A, A at columns 2, 4, 5, 7–9 and 11–13 each advance the next boundary by one.
    expect([...positions]).toEqual([0, 0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 9, 9]);
    for (let col = 0; col <= seq.length; col++) expect(positions[col]).toBe(getOriginalPos(seq, col));
  });

  it('is the identity for an ungapped sequence', () => {
    expect([...alignedToOriginalPositions('ATG')]).toEqual([0, 1, 2, 3]);
  });
});


describe('feature extraction and CDS frame', () => {
  it.each([
    { codon_start: '1', codingSeq: 'AACCGG', alignedIndices: [9, 8, 6, 4, 1, 2] },
    { codon_start: '2', codingSeq: 'ACCGG', alignedIndices: [8, 6, 4, 1, 2] },
    { codon_start: '3', codingSeq: 'CCGG', alignedIndices: [6, 4, 1, 2] },
  ])('applies codon_start=$codon_start after interval orientation and gap removal', ({ codon_start, codingSeq, alignedIndices }) => {
    // rc(TT) + rc(GG) + GG, in evaluation order; hyphens have no source base.
    const feature = { start: 1, end: 10, strand: -1 as const, metadata: { codon_start }, segments: [
      { start: 8, end: 10, strand: -1 as const },
      { start: 4, end: 7, strand: -1 as const },
      { start: 1, end: 3, strand: 1 as const },
    ] };
    expect(extractFeatureSequence(feature, '-GG-G-G-TT')).toEqual({
      featureSeq: 'AACCGG', alignedIndices: [9, 8, 6, 4, 1, 2],
    });
    expect(extractCodingSequence(feature, '-GG-G-G-TT')).toEqual({
      codingSeq, alignedIndices, baseStrands: [-1, -1, -1, -1, 1, 1].slice(Number(codon_start) - 1),
    });
  });

  it('complements IUPAC and RNA residues with source indices in reverse order', () => {
    expect(extractFeatureSequence({ start: 0, end: 16, strand: -1 }, 'ACGURYSWKMBDHVN-', 'rna'))
      .toEqual({ featureSeq: 'NBDHVKMWSRYACGU', alignedIndices: [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] });
  });

  it('extracts no residues or indices from an empty interval', () => {
    expect(extractFeatureSequence({ start: 2, end: 2, strand: -1 }, 'ACGT'))
      .toEqual({ featureSeq: '', alignedIndices: [] });
  });
});

it('extracts explicit circular wraps in per-part evaluation order and keeps site joins empty', () => {
  const wrap = { start: 8, end: 2, strand: 1 as const, segments: [{ start: 8, end: 2 }] };
  expect(extractFeatureSequence(wrap, 'ACGTACGTGA').featureSeq).toBe('GAAC');
  expect(extractFeatureSequence({ ...wrap, segments: [{ start: 8, end: 2, strand: -1 }] }, 'ACGTACGTGA').featureSeq).toBe('GTTC');
  expect(extractCodingSequence({ start: 3, end: 6, strand: 1, segments: [{ start: 3, end: 3 }, { start: 6, end: 6 }] }, 'AC-GTACGTGA')).toEqual({ codingSeq: '', alignedIndices: [] });
});

it('extracts the same reverse wrap bases and empty site joins after transposition', () => {
  const feature = { name: 'wrap', type: 'CDS', start: 8, end: 2, strand: -1 as const, segments: [{ start: 8, end: 2, strand: -1 as const }] };
  const record = { id: 'r', name: 'r', sequence: 'ACGTACGTGA', alignedSequence: 'AC-GTACGTGA', isCircular: true, features: [feature] };
  const aligned = processTransposition([record])[0];
  expect(extractFeatureSequence(aligned.features[0], aligned.alignedSequence!).featureSeq).toBe('GTTC');
  const sites = { ...feature, start: 3, end: 6, segments: [{ start: 3, end: 3, strand: -1 as const }, { start: 6, end: 6, strand: -1 as const }] };
  const siteRecord = processTransposition([{ ...record, features: [sites] }])[0];
  const { codingSeq, alignedIndices } = extractCodingSequence(siteRecord.features[0], siteRecord.alignedSequence!);
  expect(codingSeq).toBe('');
  expect(alignedIndices).toEqual([]);
  expect(translateSequence(codingSeq)).toBe('');
});

it('returns no derived bases or indices for invalid linear geometry', () => {
  const invalid = { start: 8, end: 2, strand: 1 as const, segments: [{ start: 8, end: 2 }] };
  expect(extractFeatureSequence(invalid, 'ACGTACGTGA', 'dna', { isCircular: false })).toEqual({ featureSeq: '', alignedIndices: [] });
  expect(extractCodingSequence(invalid, 'ACGTACGTGA', { isCircular: false })).toEqual({ codingSeq: '', alignedIndices: [] });
});

it('does not extract an invalid source part after alignment clamps its endpoints', () => {
  const source = { id: 'r', name: 'r', sequence: 'ACGTACGTGA', alignedSequence: 'AC-GTACGTGA', features: [
    { name: 'invalid', type: 'CDS', start: 0, end: 15, strand: 1 as const },
  ] };
  const aligned = processTransposition([source])[0];
  expect(extractCodingSequence(aligned.features[0], aligned.alignedSequence!, { ...aligned, biologicalLength: source.sequence.length })).toEqual({ codingSeq: '', alignedIndices: [] });
});


it.each([
  { biologicalLength: 6, codingSeq: 'ATG', alignedIndices: [0, 1, 2] },
  { biologicalLength: 5, codingSeq: '', alignedIndices: [] },
])('validates aligned source geometry using supplied length $biologicalLength', ({ biologicalLength, codingSeq, alignedIndices }) => {
  const feature = { start: 0, end: 3, strand: 1 as const,
    biological: { start: 3, end: 6, strand: 1 as const } };
  expect(extractCodingSequence(feature, 'ATG---', { isCircular: false, biologicalLength }))
    .toEqual({ codingSeq, alignedIndices });
});

// #245 (OBS-04): bases of another entry cannot be read from this record. For local ACGT,
// J00194.1:2..3 must not extract CG.
describe('extractFeatureSequence – remote parts', () => {
  it.each(['J00194.1:2..3', 'join(1..2,J00194.1:2..3)'])('extracts nothing for %s', location => {
    const parsed = parseLocation(location);
    expect(extractFeatureSequence({ ...parsed }, 'ACGT').featureSeq).toBe('');
  });
});

it('never substitutes table 1 for an invalid code, even where table-1 residues are invariant', () => {
  expect(translateSequence('ATGTGGTGAGCT', 99)).toBe('????');
  expect(translateSequence('augugguga', NaN)).toBe('???');
});
