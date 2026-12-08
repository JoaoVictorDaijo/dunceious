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
import { handleBioMessage } from '../bio';
import type { SeqRecord } from '../../../domain/bio/types';
import type { ParseFastaRequest } from '../../protocol';

function parseFasta(content: string, options: Pick<ParseFastaRequest, 'asAlignment'> = {}) {
  return handleBioMessage({ type: 'PARSE_FASTA', filename: 'fixture.fa', content, ...options });
}

function makeRecord(id: string, sequence: string): SeqRecord {
  return { id, name: id, sequence, features: [], alignedSequence: sequence };
}

describe('handleBioMessage — PARSE_FASTA', () => {
  it('returns FASTA_SUCCESS with parsed records and echoes asAlignment', () => {
    const res = parseFasta('>a\nACGT', { asAlignment: true });
    expect(res).toMatchObject({ type: 'FASTA_SUCCESS', filename: 'fixture.fa', asAlignment: true });
    if (res.type === 'FASTA_SUCCESS') {
      expect(res.alignedData).toHaveLength(1);
      expect(res.alignedData[0].id).toBe('a');
    }
  });

  it('PARSE_FASTA request parses multi-sequence FASTA', () => {
    const fasta = '>seq1\nACGT\n>seq2\nTGCA\n';
    const resp = parseFasta(fasta);
    expect(resp.type).toBe('FASTA_SUCCESS');
    if (resp.type === 'FASTA_SUCCESS') {
      expect(resp.alignedData).toHaveLength(2);
      expect(resp.alignedData[0]?.id).toBe('seq1');
      expect(resp.alignedData[1]?.sequence).toBe('TGCA');
    }
  });

  it('echoes asAlignment=false on FASTA_SUCCESS', () => {
    const res = parseFasta('>a\nACGT', { asAlignment: false });
    expect(res).toMatchObject({ type: 'FASTA_SUCCESS', filename: 'fixture.fa', asAlignment: false });
  });
});

describe('handleBioMessage — PARSE_ANNOTATIONS format dispatch', () => {
  function parseAnnotations(filename: string, content: string) {
    const res = handleBioMessage({ type: 'PARSE_ANNOTATIONS', filename, content });
    if (res.type !== 'ANNOTATIONS_SUCCESS') throw new Error('expected ANNOTATIONS_SUCCESS');
    return res.annotations.chr1[0];
  }

  it.each([
    ['x.bed', 'chr1\t0\t5\tn\t2', 'interval'],
    ['x.bedgraph', 'chr1\t0\t5\t1.5', 'line'],
    ['noext', 'chr1\t0\t5\tn\t2', 'interval'],
  ])('dispatches %s with first row %s to a track parser', (filename, content, kind) => {
    expect((parseAnnotations(filename, content) as { kind: string }).kind).toBe(kind);
  });

  it.each(['x.gff3', 'noext'])('dispatches %s to GFF3 and rebases start', filename => {
    const content = 'chr1\ts\tgene\t10\t20\t.\t+\t0\tID=g';
    expect((parseAnnotations(filename, content) as { start: number }).start).toBe(9);
  });
});

describe('handleBioMessage — records & genbank routing', () => {
  it('returns both aligned records in the SUCCESS reply', () => {
    const resp = handleBioMessage({
      type: 'PROCESS_RECORDS',
      records: [makeRecord('r1', 'ACGT'), makeRecord('r2', 'ACGT')],
    });
    expect(resp.type).toBe('SUCCESS');
    if (resp.type === 'SUCCESS') {
      expect(resp.records).toHaveLength(2);
    }
  });

  it('routes PROCESS_RECORDS to transposition + consensus (empty input)', () => {
    const res = handleBioMessage({ type: 'PROCESS_RECORDS', records: [] });
    expect(res.type).toBe('SUCCESS');
    if (res.type === 'SUCCESS') {
      expect(res.records).toEqual([]);
      expect(res.consensus).toBe('');
    }
  });
  it('routes PARSE_GENBANK to the GenBank parser', () => {
    const gb = 'LOCUS       TEST        10 bp    DNA     linear   UNK 01-JAN-2020\nORIGIN\n        1 atgcaaatag\n//\n';
    const res = handleBioMessage({ type: 'PARSE_GENBANK', filename: 'fixture.fa', content: gb });
    expect(res.type).toBe('PARSE_SUCCESS');
  });

  it('PARSE_GENBANK request parses a minimal GenBank record', () => {
    const gb = `LOCUS       TEST001       10 bp    DNA             LIN 01-JAN-2024
DEFINITION  Protocol test record.
FEATURES             Location/Qualifiers
     gene            1..10
                     /gene="testGene"
ORIGIN
        1 atgcatgcat
//
`;
    const resp = handleBioMessage({ type: 'PARSE_GENBANK', filename: 'fixture.fa', content: gb });
    expect(resp.type).toBe('PARSE_SUCCESS');
    if (resp.type === 'PARSE_SUCCESS') {
      expect(resp.records).toHaveLength(1);
      expect(resp.records[0]?.id).toBe('TEST001');
    }
  });

  it('returns the refusal finding and declared categories for mixed GenBank records', () => {
    const content = 'LOCUS       DNA_RECORD  3 bp  DNA\nORIGIN\n        1 acg\n//\n'
      + 'LOCUS       PROTEIN_RECORD  2 aa\nORIGIN\n        1 mk\n//\n';
    const reply = handleBioMessage({ type: 'PARSE_GENBANK', filename: 'mixed.gb', content });
    // The LOCUS units declare a nucleotide record followed by a protein record.
    expect(reply).toMatchObject({
      type: 'PARSE_REFUSED', categories: ['nucleotide', 'protein'],
      findings: expect.arrayContaining([expect.objectContaining({ tier: 'refuse', code: 'molecule-mixture' })]),
    });
  });

  it('returns the detected GenBank category and a warning for mismatched translation', () => {
    const content = `LOCUS       CDS_RECORD  9 bp  DNA
FEATURES             Location/Qualifiers
     CDS             1..9
                     /transl_table=1
                     /translation="MM"
ORIGIN
        1 atgaaataa
//
`;
    const reply = handleBioMessage({ type: 'PARSE_GENBANK', filename: 'cds.gb', content });
    // LOCUS says bp DNA. NCBI table 1 gives ATG → M, AAA → K, TAA → stop.
    expect(reply).toMatchObject({
      type: 'PARSE_SUCCESS', incomingCategory: 'nucleotide',
      findings: expect.arrayContaining([expect.objectContaining({
        tier: 'warning', code: 'translation-mismatch', message: 'Stored /translation differs from the DNA-derived protein.',
      })]),
    });
  });
});
