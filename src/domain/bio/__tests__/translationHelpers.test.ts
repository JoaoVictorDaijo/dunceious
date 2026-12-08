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

import { describe, it, expect } from 'vitest';
import {
  extractCodingSequence,
  detectEarlyStop,
  translateSequence,
  translateFeature,
  isFeatureBroken,
} from '../sequence';

type CodingSequenceCase = [
  name: string,
  feature: Parameters<typeof extractCodingSequence>[0],
  sequence: string,
  expectedSequence: string,
  expectedIndices: number[],
];

describe('extractCodingSequence – forward strand', () => {
  const seq = 'ATGCCCGAGTAGAAA'; // ATG=M, CCC=P, GAG=E, TAG=*, AAA=K

  it.each<CodingSequenceCase>([
    ['extracts a simple linear feature',
      { strand: 1, start: 0, end: 9 },
      seq, 'ATGCCCGAG', [0, 1, 2, 3, 4, 5, 6, 7, 8]],
    // join(0..3, 6..9) → ATG + GAG = ATGGAG
    ['extracts a multi-segment (join) feature and concatenates segments in order',
      { strand: 1, start: 0, end: 9, segments: [{ start: 0, end: 3 }, { start: 6, end: 9 }] },
      seq, 'ATGGAG', [0, 1, 2, 6, 7, 8]],
    ['skips gap characters ("-") from an aligned sequence',
      { strand: 1, start: 0, end: 12 },
      'ATG---CCCGAG', 'ATGCCCGAG', [0, 1, 2, 6, 7, 8, 9, 10, 11]],
  ])('%s', (_name, feature, sequence, expectedSequence, expectedIndices) => {
    const { codingSeq, alignedIndices } = extractCodingSequence(feature, sequence);
    expect(codingSeq).toBe(expectedSequence);
    expect(alignedIndices).toEqual(expectedIndices);
  });
});

describe('extractCodingSequence – reverse strand', () => {
  // Sequence: ATGCCC  positions 0-5
  // RC of ATGCCC = GGGCAT
  const seq = 'ATGCCCGAG';

  it('reverse-complements the coding sequence for a minus-strand feature', () => {
    const { codingSeq } = extractCodingSequence(
      { strand: -1, start: 0, end: 6 },
      seq
    );
    expect(codingSeq).toBe('GGGCAT'); // RC of ATGCCC
  });

  it('reverses alignedIndices for a minus-strand feature', () => {
    const { alignedIndices } = extractCodingSequence(
      { strand: -1, start: 0, end: 6 },
      seq
    );
    expect(alignedIndices).toEqual([5, 4, 3, 2, 1, 0]);
  });
});

describe('extractCodingSequence – mixed-strand (trans-splice)', () => {
  it('orients each segment by its own strand without reverse-complementing the whole feature', () => {
    // join(complement(0..3), 6..9) over ATGAAACCC:
    //   segment 0 (minus): RC of seq[0:3]='ATG' → 'CAT'
    //   segment 1 (plus):  seq[6:9]='CCC'
    const { codingSeq, alignedIndices } = extractCodingSequence(
      {
        strand: 1,
        start: 0,
        end: 9,
        segments: [
          { start: 0, end: 3, strand: -1 },
          { start: 6, end: 9, strand: 1 },
        ],
      },
      'ATGAAACCC'
    );
    expect(codingSeq).toBe('CATCCC');
    expect(alignedIndices).toEqual([2, 1, 0, 6, 7, 8]);
  });
});

describe('extractCodingSequence – codon_start (reading-frame phase)', () => {
  it('drops leading bases per /codon_start on the forward strand', () => {
    const seq = 'CATGCCCGAG'; // codon_start=2 ⇒ translation begins at index 1
    const { codingSeq, alignedIndices } = extractCodingSequence(
      { strand: 1, start: 0, end: 10, metadata: { codon_start: '2' } },
      seq
    );
    expect(codingSeq).toBe('ATGCCCGAG');
    expect(alignedIndices).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('defaults to frame 1 when codon_start is absent', () => {
    const { codingSeq } = extractCodingSequence({ strand: 1, start: 0, end: 10 }, 'CATGCCCGAG');
    expect(codingSeq).toBe('CATGCCCGAG');
  });

  it('applies codon_start after reverse-complementing a minus-strand feature', () => {
    // RC of ATGCCC = GGGCAT; codon_start=3 drops the leading 2 bases ⇒ GCAT
    const { codingSeq, alignedIndices } = extractCodingSequence(
      { strand: -1, start: 0, end: 6, metadata: { codon_start: '3' } },
      'ATGCCC'
    );
    expect(codingSeq).toBe('GCAT');
    expect(alignedIndices).toEqual([3, 2, 1, 0]);
  });
});

describe('extractCodingSequence – circular wrap-around (start > end)', () => {
  // Genome of length 10: 'CCCATGAAAG'
  // A circular CDS that wraps origin: positions 8..10 then 0..3 (i.e. start=8, end=3)
  // Genomic positions 8,9 → 'AG', then positions 0,1,2 → 'CCC'  → 'AGCCC'
  const genome = 'CCCATGAAAG'; // length 10

  it.each<CodingSequenceCase>([
    ['wraps around origin using explicit segments',
      { strand: 1, start: 8, end: 3, segments: [{ start: 8, end: 10 }, { start: 0, end: 3 }] },
      genome, 'AGCCC', [8, 9, 0, 1, 2]],
    // positions 8,9 → 'AG', then 0,1,2 → 'CCC'
    ['wraps around origin without explicit segments when start > end',
      { strand: 1, start: 8, end: 3 },
      genome, 'AGCCC', [8, 9, 0, 1, 2]],
    ['omits the empty leading part when start == seqLength',
      { strand: 1, start: 10, end: 3 },
      genome, 'CCC', [0, 1, 2]],
    ['omits the empty trailing part when end == 0',
      { strand: 1, start: 8, end: 0 },
      genome, 'AG', [8, 9]],
  ])('%s', (_name, feature, sequence, expectedSequence, expectedIndices) => {
    const { codingSeq, alignedIndices } = extractCodingSequence(feature, sequence);
    expect(codingSeq).toBe(expectedSequence);
    expect(alignedIndices).toEqual(expectedIndices);
  });

  it('wraps origin on reverse strand', () => {
    // Same region but reverse strand: RC of 'AGCCC' = 'GGGCT'
    const { codingSeq } = extractCodingSequence(
      { strand: -1, start: 8, end: 3 },
      genome
    );
    expect(codingSeq).toBe('GGGCT');
  });
});

describe('detectEarlyStop', () => {
  it.each([
    // ATG TGA GAG → M _ E
    ['returns true for TGA early stop', 'ATGTGAGAG', true],
    // CCC TAA GAG → P _ E
    ['returns true for TAA early stop', 'CCCTAAGAG', true],
    // ATG TAA → only one codon before the last
    ['returns false for two codons when only the last is a stop', 'ATGTAA', false],
  ] as const)('%s', (_name, sequence, earlyStop) => {
    expect(detectEarlyStop(sequence)).toBe(earlyStop);
  });

  it('claims no early stop without a following complete codon', () => {
    for (const seq of ['', 'T', 'TA', 'TAA', 'TAAA', 'TAAAA']) {
      expect(detectEarlyStop(seq), seq).toBe(false);
    }
    expect(detectEarlyStop('TAAATG')).toBe(true);
  });
});

describe('translateFeature', () => {
  it('recomputes when /translation is absent', () => {
    expect(translateFeature({}, 'ATGCCCGAG')).toBe('MPE');
  });

  it('shows the annotated initiator (Met) for an alternative start codon', () => {
    // ATT is Ile when translated literally, but the CDS annotates it as the Met start.
    expect(translateFeature({ metadata: { translation: 'MPE' } }, 'ATTCCCGAG')).toBe('MPE');
    expect(translateSequence('ATTCCCGAG')).toBe('IPE'); // what recomputation would give
  });

  it('falls back to the computed terminal stop that /translation omits', () => {
    // /translation omits the trailing stop, so codon 2 (TAA) has no stored residue.
    expect(translateFeature({ metadata: { translation: 'MP' } }, 'ATGCCCTAA')).toBe('MP_');
  });

  it('merges a short stored protein with computed residues under the requested code', () => {
    expect(translateFeature({ metadata: { translation: 'M' } }, 'GTGTGATAA', 4)).toBe('MW_');
    expect(translateFeature({ metadata: { translation: '' } }, 'GTGTGATAA', 4)).toBe('VW_');
  });

  it('does not invent codons for a longer stored translation or empty coding sequence', () => {
    expect(translateFeature({ metadata: { translation: 'MPEXYZ' } }, 'ATTCCCGAGA')).toBe('MPE');
    expect(translateFeature({ metadata: { translation: 'MPE' } }, '')).toBe('');
  });

  it('preserves transl_except recoding (selenocysteine) from /translation', () => {
    // Internal TGA is a stop under the standard code but recoded to U by /transl_except.
    expect(translateFeature({ metadata: { translation: 'MUP' } }, 'ATGTGACCC')).toBe('MUP');
  });
});

describe('isFeatureBroken', () => {
  it('recomputes an early stop when /translation is absent', () => {
    expect(isFeatureBroken({}, 'ATGTAGGAG')).toBe(true); // M _ E
    expect(isFeatureBroken({}, 'ATGCCCGAG')).toBe(false); // M P E
  });

  it('treats an empty stored translation as absent', () => {
    expect(isFeatureBroken({ metadata: { translation: '' } }, 'ATGTAGGAG')).toBe(true);
  });

  it('flags a DNA stop even if the stored protein has none', () => {
    // Recomputing this selenocysteine CDS would read the internal TGA as an early stop.
    expect(detectEarlyStop('ATGTGACCC')).toBe(true);
    expect(isFeatureBroken({ metadata: { translation: 'MUP' } }, 'ATGTGACCC')).toBe(true);
  });

  it('does not infer a DNA stop from stored stops', () => {
    expect(isFeatureBroken({ metadata: { translation: 'M*P' } }, 'ATGCCCGAG')).toBe(false);
    expect(isFeatureBroken({ metadata: { translation: 'M_P' } }, 'ATGCCCGAG')).toBe(false);
  });

  it('tolerates a trailing stop in /translation as normal termination', () => {
    expect(isFeatureBroken({ metadata: { translation: 'MP*' } }, 'ATGCCCTAA')).toBe(false);
    expect(isFeatureBroken({ metadata: { translation: 'MP_' } }, 'ATGCCCTAA')).toBe(false);
  });
});
