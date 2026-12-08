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

import { it, expect } from 'vitest';
import type { SeqRecord } from '@/src/domain/bio/types';
import { extractCodingSequence, translateSequence } from '@/src/domain/bio/sequence';
import { exportToGenBank } from '@/src/core/genbank/serialize';
import { parseGenBank } from '@/src/core/genbank';
import { parseGFF3, exportToGff3 } from '../gff3';

const record = (features: SeqRecord['features'], sequence = 'AATGAAACCC'): SeqRecord => ({
  id: 's', name: 's', sequence, features,
});
const rows = (text: string) => text.split('\n').filter(line => line && !line.startsWith('#')).map(line => line.split('\t'));

it.each([
  ['+', 'AATGAAACCC', '1', '0'],
  ['-', 'GGGTTTCATT', '0', '1'],
])('uses the first transcription phase for CDS translation on %s', (strand, sequence, lowPhase, highPhase) => {
  const input = `s\tx\tCDS\t1\t4\t.\t${strand}\t${lowPhase}\tID=c\ns\tx\tCDS\t5\t10\t.\t${strand}\t${highPhase}\tID=c`;
  const [feature] = parseGFF3(input).features.s;
  const protein = translateSequence(extractCodingSequence(feature, sequence).codingSeq);
  expect(protein).toBe('MKP');
  expect(feature.metadata?.codon_start).toBe('2');
  const gb = parseGenBank(exportToGenBank([record([feature], sequence)]).text).records[0];
  const cds = gb.features.find(f => f.type === 'CDS')!;
  expect(translateSequence(extractCodingSequence(cds, gb.sequence).codingSeq)).toBe(protein);
});

it('honors a single-part imported phase before any export', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t10\t.\t+\t1\tID=c').features.s;
  expect(extractCodingSequence(feature, 'AATGAAACCC').codingSeq).toBe('ATGAAACCC');
  expect(rows(exportToGff3([record([feature])]).text)[1][7]).toBe('1');
});

it('exports the current reading frame after editing an imported CDS', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t10\t.\t+\t1\tID=c').features.s;
  feature.metadata!.codon_start = '3';
  const output = rows(exportToGff3([record([feature])]).text)[1];
  expect(output[7]).toBe('2');
  expect(output[8]).toContain('codon_start=3');
});

it('recalculates imported multipart phases after geometry edits', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t4\t.\t+\t1\tID=c\ns\tx\tCDS\t7\t10\t.\t+\t0\tID=c').features.s;
  feature.segments![0].end = 3;
  expect(rows(exportToGff3([record([feature])]).text).slice(1).map(row => row[7])).toEqual(['1', '1']);
});

it('recalculates imported phases after a strand edit', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t4\t.\t+\t1\tID=c\ns\tx\tCDS\t7\t10\t.\t+\t0\tID=c').features.s;
  feature.strand = -1;
  expect(rows(exportToGff3([record([feature])]).text).slice(1).map(row => row[7])).toEqual(['0', '1']);
});

it('preserves GFF3 attribute lists and literal encoded commas independently', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t10\t.\t+\t0\tID=c;Parent=t1,t2;Dbxref=GeneID:1,DB:literal%2Ccomma;Alias=a,b').features.s;
  const targets = ['t1', 't2'].map(ID => ({ ...feature, type: 'mRNA', metadata: { ID } }));
  const text = exportToGff3([record([feature, ...targets])]).text;
  expect(rows(text)[1][8]).toContain('Parent=s.2,s.3');
  expect(rows(text)[1][8]).toContain('Dbxref=GeneID%3A1,DB%3Aliteral%2Ccomma');
  expect(rows(text)[1][8]).toContain('Alias=a,b');
  const reparsed = parseGFF3(text).features.s[0];
  expect(reparsed.metadata?.Dbxref).toBe('GeneID:1,DB:literal,comma');
});

it('does not reuse imported list values after an attribute edit', () => {
  const [feature] = parseGFF3('s\tx\tCDS\t1\t10\t.\t+\t0\tID=c;Dbxref=DB:1,DB:2').features.s;
  feature.metadata!.Dbxref = 'DB:new, literal';
  expect(rows(exportToGff3([record([feature])]).text)[1][8]).toContain('Dbxref=DB%3Anew%2C%20literal');
});

it('preserves canonical INSDC qualifier spelling through GFF3 and GenBank', () => {
  const input = record([{ type: 'CDS', name: 'c', start: 0, end: 10, strand: 1,
    metadata: { EC_number: '1.2.3.4', circular_RNA: '', Custom_Key: 'custom' } }]);
  const gff = exportToGff3([input]).text;
  const parsed = parseGFF3(gff).features.s;
  const gb = exportToGenBank([record(parsed)]).text;
  expect(gb).toContain('/EC_number="1.2.3.4"');
  expect(gb).toContain('/circular_RNA\n');
  expect(parsed[0].metadata?.custom_key).toBe('custom');
});

it('remaps GFF3 relationships after allocating all feature IDs', () => {
  const parsed = parseGFF3('s\tx\tmRNA\t1\t10\t.\t+\t.\tID=t;Parent=g\ns\tx\tgene\t1\t10\t.\t+\t.\tID=g\ns\tx\tCDS\t1\t10\t.\t+\t0\tID=c;Parent=t;Derives_from=g');
  const data = rows(exportToGff3([record(parsed.features.s)]).text);
  expect(data[1][8]).toContain('Parent=s.2');
  expect(data[3][8]).toContain('Parent=s.1');
  expect(data[3][8]).toContain('Derives_from=s.2');
});

it('omits only absent relationship targets and reports each affected attribute', () => {
  const parsed = parseGFF3('s\tx\tmRNA\t1\t10\t.\t+\t.\tID=t\ns\tx\tCDS\t1\t10\t.\t+\t0\tID=c;Parent=t,missing;Derives_from=absent');
  const { text, report } = exportToGff3([record(parsed.features.s)]);
  const attrs = rows(text)[2][8];
  expect(attrs).toContain('Parent=s.1');
  expect(attrs).not.toContain('missing');
  expect(attrs).not.toContain('Derives_from');
  expect(report.droppedAttributes).toBe(2);
});

it('exports source qualifiers beyond editable details without bypassing detail validation', () => {
  const input = record([{ type: 'source', name: 'source', start: 0, end: 10, strand: 1,
    metadata: { isolate: 'K1', strain: 'S1', environmental_sample: '', collection_date: 'bad edit', organism: 'virus' } }]);
  input.fileDetails = { organism: 'virus', collectionDate: '2014' };
  const { text, report } = exportToGff3([input]);
  const metadata = parseGFF3(text).details.s.feature.metadata;
  expect(metadata).toMatchObject({ isolate: 'K1', strain: 'S1', environmental_sample: '', organism: 'virus' });
  expect(metadata).not.toHaveProperty('collection_date');
  expect(report.invalidDetailsOmitted.collectionDate).toBe(1);
  expect(rows(text)).toHaveLength(1);
});

it.each([
  ['<1..>10', 1],
  ['complement(<1..>10)', 1],
  ['join(<1..3,7..>10)', 2],
  ['complement(join(<1..3,7..>10))', 2],
  ['join(complement(<1..3),7..>10)', 2],
])('preserves partial endpoints through GenBank and GFF3 for %s', (locationString, rowCount) => {
  const gb = `LOCUS       s 10 bp DNA linear\nFEATURES             Location/Qualifiers\n     CDS             ${locationString}\nORIGIN\n        1 aatgaaaccc\n//`;
  const input = parseGenBank(gb).records[0];
  const gff = exportToGff3([input]).text;
  const features = parseGFF3(gff).features.s;
  const result = parseGenBank(exportToGenBank([record(features)]).text).records[0];
  expect(result.features.find(f => f.type === 'CDS')?.locationString).toBe(locationString);
  expect(gff).toContain('start_range=.,1');
  expect(gff).toContain('end_range=10,.');
  const cdsRows = rows(gff).slice(1);
  // Each interval in the input location contributes one CDS row after the landmark row.
  expect(cdsRows).toHaveLength(rowCount);
  expect(cdsRows.every(row => row[8].includes('partial=true'))).toBe(true);
});

it('remaps repeated imported IDs within each record independently', () => {
  const inputs = ['a', 'b'].map(id => ({ ...record(parseGFF3(`${id}\tx\tgene\t1\t10\t.\t+\t.\tID=g\n${id}\tx\tCDS\t1\t10\t.\t+\t0\tID=c;Parent=g`).features[id]), id }));
  const { text, report } = exportToGff3(inputs);
  const cds = rows(text).filter(row => row[2] === 'CDS');
  expect(cds.map(row => row[8])).toEqual([
    expect.stringContaining('Parent=a.1'), expect.stringContaining('Parent=b.1'),
  ]);
  expect(report.droppedAttributes).toBe(0);
});

// GFF3 1.26 column 2 names the procedure that generated the feature, so expectations are spec literals.
it('keeps the imported source column and the remapped relations it travels with', () => {
  const input = 'a\ttoolX\tgene\t1\t4\t.\t+\t.\tID=g;Name=G\na\tAUGUSTUS\tmRNA\t1\t4\t.\t+\t.\tID=t;Parent=g\na\t.\tpolypeptide\t1\t4\t.\t+\t.\tID=p;Derives_from=t';
  const features = parseGFF3(input).features.a;
  expect(features[0].metadata?.source).toBe('toolX');
  const { text, report } = exportToGff3([{ ...record(features, 'AAAA'), id: 'a' }]);
  const exported = rows(text).slice(1);
  expect(exported.map(row => row[1])).toEqual(['toolX', 'AUGUSTUS', '.']);
  expect(exported[1][8]).toContain('Parent=a.1');
  expect(exported[2][8]).toContain('Derives_from=a.2');
  expect(exported.every(row => !/(^|;)source=/.test(row[8]))).toBe(true);
  expect(report.droppedAttributes).toBe(0);
});

it('keeps the imported source after the feature is edited', () => {
  const [feature] = parseGFF3('s\ttoolX\tgene\t1\t4\t.\t+\t.\tID=g').features.s;
  const edited = { ...feature, start: 1, end: 6, segments: [{ start: 1, end: 6 }], hubEdit: 'edited' as const };
  expect(rows(exportToGff3([record([edited])]).text)[1][1]).toBe('toolX');
});

it.each([
  ['my%09tool', 'my\ttool'],
  ['50%25%20cut', '50% cut'],
  ['ab%0Ac', 'ab\nc'],
  ['GeneMark.hmm', 'GeneMark.hmm'],
])('round-trips the escaped source %s', (column, decoded) => {
  const [feature] = parseGFF3(`s\t${column}\tgene\t1\t4\t.\t+\t.\tID=g`).features.s;
  expect(feature.metadata?.source).toBe(decoded);
  expect(rows(exportToGff3([record([feature])]).text)[1][1]).toBe(column.replace('%20', ' '));
});

it('keeps a non-conforming literal percent sign as text', () => {
  const [feature] = parseGFF3('s\t100%tool\tgene\t1\t4\t.\t+\t.\tID=g').features.s;
  expect(feature.metadata?.source).toBe('100%tool');
  expect(rows(exportToGff3([record([feature])]).text)[1][1]).toBe('100%25tool');
});

it.each([
  ['a feature of unknown origin', {}, '.'],
  ['an edited feature of unknown origin', { hubEdit: 'edited' as const }, '.'],
  ['an empty imported source', { metadata: { source: '' } }, '.'],
  ['a feature added in Dunceious', { hubEdit: 'added' as const }, 'Dunceious'],
  ['an added feature with a typed source', { hubEdit: 'added' as const, metadata: { source: 'manual curation' } }, 'manual curation'],
])('writes the source column for %s', (_, overrides, expected) => {
  const feature = { type: 'gene', name: 'g', start: 0, end: 4, strand: 1 as const, ...overrides };
  expect(rows(exportToGff3([record([feature])]).text)[1][1]).toBe(expected);
});

it('writes an undefined source on a region row of unknown origin', () => {
  expect(rows(exportToGff3([record([])]).text)[0][1]).toBe('.');
});

it('keeps remote position, written order and parent orientation when splitting an explicit minus interval', () => {
  const source: SeqRecord = { ...record([{
    type: 'gene', name: 'c', start: 0, end: 12, strand: 1, operator: 'join',
    segments: [{ start: 8, end: 2, strand: -1 }, { start: 4, end: 5, strand: 1 }, { start: 5, end: 7, strand: -1 }],
    remoteParts: [{ accession: 'AB123.1', start: 2, end: 4, strand: 1, index: 3 }],
    writtenOrder: [2, 0, 1],
  }], 'ACGTACGTACGT'), isCircular: true };
  const text = exportToGff3([source]).text;
  expect(rows(text).slice(1).map(row => [row[3], row[4], row[6]])).toEqual([
    ['9', '14', '-'], ['5', '5', '+'], ['6', '7', '-'],
  ]);
  const [feature] = parseGFF3(text).features.s;
  // INSDC written order: complement(join(complement(join(5,complement(6..7))),9..12,1..2)).
  expect(feature).toMatchObject({ strand: 1, writtenOrder: [3, 2, 0, 1],
    remoteParts: [{ accession: 'AB123.1', start: 2, end: 4, strand: 1, index: 4 }] });
});

it('ranks split minus pieces in INSDC written order under an outer complement', () => {
  const [source] = parseGenBank(`LOCUS       s 12 bp DNA circular
FEATURES             Location/Qualifiers
     misc_feature    complement(join(complement(4..5),9..12))
ORIGIN
        1 ATGAAACCCTAA
//`).records;
  const [feature] = source.features;
  const [minus, plus] = feature.segments!;
  delete feature.locationString;
  feature.segments = [{ ...minus, end: 2 }, plus];

  const { text } = exportToGff3([source]);
  // complement(join(complement(4..5),9..12,1..2)) writes 4..5, 9..12, 1..2.
  expect(rows(text).slice(1).map(row => [row[3], row[4], row[6]])).toEqual([
    ['9', '14', '-'], ['4', '5', '+'],
  ]);
  expect(parseGFF3(text).features.s[0].writtenOrder).toEqual([2, 1, 0]);
});
