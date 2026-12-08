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
import type { SeqRecord } from '@/src/domain/bio/types';
import { parseBED, parseGFF3, parseBedGraph, exportToGff3 } from '../annotations';

describe('parseBED', () => {
  it('parses a track grouped by chromosome with score from column 5', () => {
    const out = parseBED('chr1\t10\t20\tnameCol\t7', 'f.bed');
    expect(out.chr1).toHaveLength(1);
    expect(out.chr1[0]).toMatchObject({ type: 'track', kind: 'interval', id: 'f.bed_chr1', name: 'f.bed' });
    expect(out.chr1[0].data).toEqual([{ start: 10, end: 20, value: 7 }]);
  });
  it('defaults a missing/NaN score to 0', () => {
    expect(parseBED('chr1\t10\t20', 'f.bed').chr1[0].data[0].value).toBe(0);
    // The BED reader's score contract extends the missing-score fallback in docs/standards/formats.md to NaN.
    expect(parseBED('chr1\t10\t20\tnameCol\tx', 'f.bed').chr1[0].data[0].value).toBe(0);
  });
  it('skips lines with fewer than 3 columns and NaN coordinates', () => {
    expect(parseBED('chr1\t10', 'f.bed')).toEqual({});
    expect(parseBED('chr1\tx\t20', 'f.bed')).toEqual({});
  });
  it('ignores header/#/track/browser lines and reuses one track per chrom', () => {
    // Numeric fields make the # and browser lines parse as rows if directive handling breaks.
    const out = parseBED('track name=x\n#\t0\t5\nbrowser\t0\t5\nchr1\t0\t5\nchr1\t8\t9', 'f.bed');
    expect(Object.keys(out)).toEqual(['chr1']);
    expect(out.chr1).toHaveLength(1);
    expect(out.chr1[0].data).toHaveLength(2);
  });
  it('groups features under multiple chromosomes', () => {
    const out = parseBED('chr1\t0\t5\nchr2\t3\t8', 'f.bed');
    expect(Object.keys(out).sort()).toEqual(['chr1', 'chr2']);
  });
});

describe('parseGFF3', () => {
  it('converts the 1-based start to 0-based and maps strand', () => {
    const out = parseGFF3('chr1\tsrc\tgene\t10\t20\t.\t-\t0\tID=g1');
    const f = out.features.chr1[0];
    expect(f.start).toBe(9); // 10 - 1
    expect(f.end).toBe(20);
    expect(f.strand).toBe(-1);
    expect(f.segments).toEqual([{ start: 9, end: 20 }]);
  });
  it('prefers Name over ID for the feature name and omits a "." score', () => {
    const f = parseGFF3('c\ts\tgene\t5\t9\t.\t+\t0\tID=g1;Name=myGene').features.c[0];
    expect(f.name).toBe('myGene');
    expect(f.metadata).not.toHaveProperty('score');
    expect(f.metadata).toMatchObject({ source: 's', phase: '0', ID: 'g1', Name: 'myGene' });
  });
  it('falls back to `${type}_${start+1}` when no ID/Name', () => {
    expect(parseGFF3('c\ts\tCDS\t5\t9\t.\t+\t0\tfoo=bar').features.c[0].name).toBe('CDS_5');
  });
  it('keeps a non-"." score in metadata and URL-decodes attribute values', () => {
    const f = parseGFF3('c\ts\tgene\t1\t9\t3.2\t+\t0\tID=a;note=a%20b').features.c[0];
    expect(f.metadata!.score).toBe('3.2');
    expect(f.metadata!.note).toBe('a b');
  });
  it('skips rows with fewer than 9 tab columns', () => {
    expect(parseGFF3('c\ts\tgene\t1\t9')).toEqual({ features: {}, details: {} });
  });
  it('maps an explicit plus strand to 1', () => {
    expect(parseGFF3('c\ts\tgene\t5\t9\t.\t+\t0\tID=g').features.c[0].strand).toBe(1);
  });
  it('skips a GFF3 row with a non-numeric start', () => {
    expect(parseGFF3('c\ts\tgene\tx\t9\t.\t+\t0\tID=g')).toEqual({ features: {}, details: {} });
  });
});

describe('parseBedGraph', () => {
  it('parses a line track with a numeric value', () => {
    const out = parseBedGraph('chr1\t10\t20\t3.5', 'f.bedgraph');
    expect(out.chr1[0]).toMatchObject({ kind: 'line', name: 'f.bedgraph' });
    expect(out.chr1[0].data).toEqual([{ start: 10, end: 20, value: 3.5 }]);
  });
  it('skips a row whose value is NaN (unlike BED, which defaults score to 0)', () => {
    expect(parseBedGraph('chr1\t10\t20\tx', 'f.bedgraph')).toEqual({});
  });
  it('skips lines with fewer than 4 columns', () => {
    expect(parseBedGraph('chr1\t10\t20', 'f.bedgraph')).toEqual({});
  });
  it('reuses one line track across multiple valid rows in a chrom', () => {
    const out = parseBedGraph('chr1\t0\t5\t1\nchr1\t5\t9\t2', 'f.bedgraph');
    expect(out.chr1).toHaveLength(1);
    expect(out.chr1[0].data).toHaveLength(2);
  });
});

function record(overrides: Partial<SeqRecord> = {}): SeqRecord {
  return { id: 'REC1', name: 'Record 1', sequence: 'ATGCAAATAG', features: [], ...overrides };
}

describe('exportToGff3', () => {
  it('emits the version header and a tab-delimited feature line with 1-based start', () => {
    const gff = exportToGff3([record({
      features: [{ type: 'CDS', name: 'my gene', start: 9, end: 20, strand: 1 }],
    })]).text;
    expect(gff.startsWith('##gff-version 3\n')).toBe(true);
    // start is 0-based 9 → GFF 1-based 10; end stays 20; strand '+'
    expect(gff).toContain('REC1\t.\tCDS\t10\t20\t.\t+\t0\tID=REC1.1;Name=my%20gene');
  });

  it('renders a minus-strand feature as a full tab-delimited line with 1-based start', () => {
    const gff = exportToGff3([record({
      features: [{ type: 'gene', name: 'g1', start: 3, end: 9, strand: -1 }],
    })]).text;
    // 0-based start 3 → GFF 1-based 4; end 9; strand '-'; name → ID/Name attrs.
    expect(gff).toContain('REC1\t.\tgene\t4\t9\t.\t-\t.\tID=REC1.1;Name=g1');
  });
});


describe('GFF strand provenance roundtrip', () => {
  it.each(['+', '-', '.', '?'])('roundtrips %s without changing sequence or feature coordinates', strand => {
    const features = parseGFF3(`REC1\tsynthetic\tmisc_feature\t2\t7\t.\t${strand}\t.\tID=synthetic;Name=Synthetic`).features.REC1;
    const source = record({ features });
    const snapshot = structuredClone(source);
    const exported = exportToGff3([source]).text;
    expect(exported.split('\n').find(line => line.includes('\tsequence_feature\t'))!.split('\t')[6]).toBe(strand);
    const reparsed = parseGFF3(exported).features.REC1[0];
    expect(reparsed).toMatchObject({ name: 'Synthetic', start: 1, end: 7 });
    if (strand === '.' || strand === '?') expect(reparsed.metadata?._gffStrand).toBe(strand);
    expect(source).toEqual(snapshot);
    expect(JSON.parse(JSON.stringify(source))).toEqual(source);
  });
  it('trusts the actual strand column over a spoofed internal attribute', () => {
    const f = parseGFF3('r\tsynthetic\tgene\t1\t4\t.\t+\t.\tID=g;_gffStrand=?').features.r[0];
    expect(f.metadata?._gffStrand).toBeUndefined();
  });
});
