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

// GFF3 1.26 columns 4-5: "For features that cross the origin of a circular feature (e.g. most
// bacterial genomes, plasmids, and some viral genomes), the requirement for start to be less than
// or equal to end is satisfied by making end = the position of the end + the length of the
// landmark feature." Expected bases are read from the record by hand.
import { expect, it } from 'vitest';
import { exportToGff3 } from '@/src/core/formats/gff3';
import { extractCodingSequence } from '@/src/domain/bio/sequence';
import type { SeqRecord } from '@/src/domain/bio/types';
import { handleBioMessage } from '@/src/workers/handlers/bio';
import { applyAnnotationsReply } from '../bioResponse';

const record = (isCircular: boolean, sequence = 'AAACTAACCATG'): SeqRecord => ({ id: 'x', name: 'x', sequence, features: [], isCircular });

const parse = (rows: string[]) => handleBioMessage({ type: 'PARSE_ANNOTATIONS', filename: 'x.gff3', content: ['##gff-version 3', ...rows].join('\n') });

function attach(target: SeqRecord, rows: string[]) {
  const response = parse(rows);
  if (response.type !== 'ANNOTATIONS_SUCCESS') throw new Error(JSON.stringify(response));
  return applyAnnotationsReply([target], response);
}

const codingSequence = (target: SeqRecord) => extractCodingSequence(target.features[0], target.sequence, { isCircular: target.isCircular }).codingSeq;
const declared = (rows: string[]) => ['##sequence-region x 1 12', 'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true', ...rows];
const byId = (target: SeqRecord, id: string) => target.features.find(feature => feature.metadata?.ID === id)!;

it('reads an extended row as crossing the origin when only ##sequence-region names the landmark', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBeUndefined();
  const [feature] = result.next[0].features;
  expect(feature).toMatchObject({ start: 9, end: 3, operator: 'join', segments: [{ start: 9, end: 12 }, { start: 0, end: 3 }] });
  expect(feature.metadata).toMatchObject({ codon_start: '1', _gffPhases: '["0","0"]' });
  expect(codingSequence(result.next[0])).toBe('ATGAAA');
  expect(result.warnings).toEqual([
    'x: c ends past base 12 and was read as crossing the origin of the circular sequence (GFF3 1.26 columns 4-5). The GFF3 file does not declare landmark x circular.',
  ]);
});

it('reads an extended row on a file with no landmark length, using the circular record', () => {
  const result = attach(record(true), ['x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(codingSequence(result.next[0])).toBe('ATGAAA');
});

it('keeps strand, phase and the open bound of a minus-strand extended row', () => {
  // 10..12 + 1..3 is ATGAAA, read on the minus strand as TTTCAT; phase 1 skips its first base.
  const row = 'x\t.\tCDS\t10\t15\t.\t-\t1\tID=m;partial=true;start_range=.,10';
  const result = attach(record(true), ['##sequence-region x 1 12', row]);
  const [feature] = result.next[0].features;
  expect(feature).toMatchObject({ strand: -1, segments: [{ start: 9, end: 12, partialStart: true }, { start: 0, end: 3 }] });
  expect(feature.metadata?.codon_start).toBe('2');
  expect(codingSequence(result.next[0])).toBe('TTCAT');
  const declared = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true', row]);
  expect(feature).toEqual(declared.next[0].features.find(f => f.metadata?.ID === 'm'));
});

it('splits each extended row of a multi-row feature and keeps the in-bounds rows', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t2\t4\t.\t+\t0\tID=j', 'x\t.\tCDS\t10\t13\t.\t+\t0\tID=j']);
  expect(result.next[0].features[0].segments).toEqual([{ start: 1, end: 4 }, { start: 9, end: 12 }, { start: 0, end: 1 }]);
  expect(codingSequence(result.next[0])).toBe('AACATGA');
});

it('refuses an extended row when ##sequence-region gives another length than the record', () => {
  const result = attach(record(true), ['##sequence-region x 1 14', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBe('GFF3 landmark x has ##sequence-region 1..14, but sequence x has 12 bases, so rows ending past base 12 cannot be read as origin crossings: c.');
  expect(result.totalAdded).toBe(0);
});

it('names the length mismatch, not the turn count, when a row fits the file landmark but not the record', () => {
  const result = attach(record(true), ['##sequence-region x 1 30', 'x\t.\tgene\t10\t28\t.\t+\t.\tID=g']);
  expect(result.refusal).toBe('GFF3 landmark x has ##sequence-region 1..30, but sequence x has 12 bases, so rows ending past base 12 cannot be read as origin crossings: g.');
});

it('refuses an extended row when ##sequence-region does not start at base 1', () => {
  const result = attach(record(true), ['##sequence-region x 2 10', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBe('GFF3 landmark x has ##sequence-region 2..10, but sequence x has 12 bases, so rows ending past base 12 cannot be read as origin crossings: c.');
});

it('refuses an extended row that covers more than one turn of the origin', () => {
  const result = attach(record(true), ['x\t.\tgene\t2\t20\t.\t+\t.\tID=g']);
  expect(result.refusal).toBe('GFF3 landmark x: g has a row 2..20 that is not one crossing of the origin of the 12-base landmark.');
});

it('leaves a circular record unchanged when no row passes its end', () => {
  const result = attach(record(true), ['##sequence-region x 1 12', 'x\t.\tCDS\t4\t9\t.\t+\t0\tID=c']);
  expect(result.warnings).toEqual([]);
  expect(result.next[0].features[0]).toMatchObject({ start: 3, end: 9 });
});

it('takes Is_circular=true on a base-1 landmark row of any type as the declaration', () => {
  const rows = ['##sequence-region x 1 12', 'x\t.\tchromosome\t1\t12\t.\t.\t.\tID=chromosome:x;Is_circular=true', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c'];
  expect(attach(record(false), rows).refusal).toBe('GFF3 landmark x declares Is_circular=true, but sequence x is linear.');
  const circular = attach(record(true), rows);
  expect(circular.refusal).toBeUndefined();
  expect(circular.warnings).toEqual([]);
  const cds = circular.next[0].features.find(feature => feature.metadata?.ID === 'c')!;
  expect(extractCodingSequence(cds, circular.next[0].sequence, { isCircular: true }).codingSeq).toBe('ATGAAA');
});

it.each([false, true])('refuses a circular declaration whose length differs from the record (circular record: %s)', isCircular => {
  const result = attach(record(isCircular, 'AAACTAACCATGCC'), [
    'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true',
    'x\t.\tCDS\t1\t3\t.\t+\t0\tID=j', 'x\t.\tCDS\t7\t9\t.\t+\t0\tID=j',
  ]);
  expect(result.refusal).toBe('GFF3 landmark x declares Is_circular=true for 12 bases, but sequence x has 14.');
  expect(result.warnings).toEqual([]);
});

it.each([false, true])('splits a row covering the whole molecule into both origin sides (declared: %s)', isDeclared => {
  // GFF3 1.26: end = 1 + 12 = 13 for a feature from base 2 round to base 1.
  const rows = ['x\t.\tCDS\t2\t13\t.\t+\t0\tID=c'];
  const result = attach(record(true), isDeclared ? declared(rows) : rows);
  expect(result.refusal).toBeUndefined();
  const cds = byId(result.next[0], 'c');
  expect(cds.segments).toEqual([{ start: 1, end: 12 }, { start: 0, end: 1 }]);
  expect(extractCodingSequence(cds, result.next[0].sequence, { isCircular: true }).codingSeq).toBe('AACTAACCATGA');
});

it('refuses a row that starts past the end, with or without a declaration', () => {
  expect(attach(record(true), ['x\t.\tgene\t13\t15\t.\t+\t.\tID=g']).refusal)
    .toBe('GFF3 landmark x: g has a row 13..15 that is not one crossing of the origin of the 12-base landmark.');
  expect(parse(declared(['x\t.\tgene\t13\t15\t.\t+\t.\tID=g']))).toMatchObject({
    type: 'ERROR', error: 'GFF3 row 4: g has a row 13..15 that is not one crossing of the origin of the 12-base landmark.',
  });
});

it('checks a source region that does not span the record like any other row', () => {
  const extended = attach(record(true), ['x\t.\tregion\t1\t15\t.\t+\t.\tID=x;gbkey=Src']);
  expect(extended.refusal).toBe('GFF3 landmark x: x has a row 1..15 that is not one crossing of the origin of the 12-base landmark.');
  // A short source region is not a landmark length, so the extended gene still crosses the origin.
  const short = attach(record(true), ['x\t.\tregion\t1\t8\t.\t+\t.\tID=x;gbkey=Src', 'x\t.\tgene\t10\t15\t.\t+\t.\tID=g']);
  expect(short.refusal).toBeUndefined();
  expect(byId(short.next[0], 'g').segments).toEqual([{ start: 9, end: 12 }, { start: 0, end: 3 }]);
});

it('reads a two-row minus-strand CDS with part ranks the same way as the declared path', () => {
  // part 1 = reverse complement of 10..12 + 1..3 (ATGAAA) = TTTCAT; part 2 = reverse complement of 5..7 (TAA) = TTA.
  const rows = ['x\t.\tCDS\t10\t15\t.\t-\t0\tID=m;part=1/2', 'x\t.\tCDS\t5\t7\t.\t-\t0\tID=m;part=2/2'];
  const result = attach(record(true), ['##sequence-region x 1 12', ...rows]);
  const cds = byId(result.next[0], 'm');
  expect(extractCodingSequence(cds, result.next[0].sequence, { isCircular: true }).codingSeq).toBe('TTTCATTTA');
  expect(cds).toEqual(byId(attach(record(true), declared(rows)).next[0], 'm'));
});

it('keeps the parent strand of a mixed-strand feature the same as the declared path', () => {
  const rows = ['x\t.\tmisc_feature\t10\t14\t.\t-\t.\tID=m', 'x\t.\tmisc_feature\t5\t7\t.\t+\t.\tID=m'];
  const undeclared = byId(attach(record(true), ['##sequence-region x 1 12', ...rows]).next[0], 'm');
  expect(undeclared).toEqual(byId(attach(record(true), declared(rows)).next[0], 'm'));
  expect(undeclared.strand).toBe(-1);
});

it('keeps open NCBI ranges on the outer ends of a split row and writes them back on export', () => {
  const row = 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c;partial=true;start_range=.,10;end_range=15,.';
  const result = attach(record(true), ['##sequence-region x 1 12', row]);
  const cds = byId(result.next[0], 'c');
  expect(cds.segments).toMatchObject([{ start: 9, end: 12, partialStart: true }, { start: 0, end: 3, partialEnd: true }]);
  expect(cds).toEqual(byId(attach(record(true), declared([row])).next[0], 'c'));
  const exported = exportToGff3(result.next).text.split('\n').find(line => line.includes('\tCDS\t'))!;
  expect(exported).toMatch(/\tCDS\t10\t15\t/);
  expect(exported).toContain('start_range=.,10');
  expect(exported).toContain('end_range=15,.');
});

it.each([
  ['chromosome first', ['x\t.\tchromosome\t1\t12\t.\t.\t.\tID=c;Is_circular=true', 'x\t.\tregion\t1\t9\t.\t+\t.\tID=r;Is_circular=true'], '12 and 9'],
  ['region first', ['x\t.\tregion\t1\t9\t.\t+\t.\tID=r;Is_circular=true', 'x\t.\tchromosome\t1\t12\t.\t.\t.\tID=c;Is_circular=true'], '9 and 12'],
])('refuses Is_circular=true rows that disagree on the landmark length (%s)', (_, rows, ends) => {
  expect(attach(record(true), rows).refusal).toBe(`GFF3 landmark x has Is_circular=true rows ending at ${ends}, which disagree on its length.`);
});

it('refuses an Is_circular=true row that disagrees with ##sequence-region', () => {
  const result = attach(record(true), ['##sequence-region x 1 14', 'x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=true']);
  expect(result.refusal).toBe('GFF3 landmark x has an Is_circular=true row ending at 12, but its ##sequence-region gives 1..14.');
});

it('refuses an Is_circular=true row when ##sequence-region does not start at base 1', () => {
  const rows = ['##sequence-region x 2 10', 'x\t.\tchromosome\t1\t12\t.\t.\t.\tID=x;Is_circular=true', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c'];
  expect(attach(record(true), rows).refusal).toBe('GFF3 landmark x has an Is_circular=true row ending at 12, but its ##sequence-region gives 2..10.');
});

it('keeps a declaration that follows a shorter gbkey=Src region', () => {
  // Two local pieces after the split, then the remote interval at index 2 (Dunceious private attributes).
  const attrs = 'insdc_written_order=0,1;insdc_remote=2:J00194.1:5..7';
  const rows = ['x\t.\tregion\t1\t8\t.\t+\t.\tID=s;gbkey=Src', 'x\t.\tchromosome\t1\t12\t.\t.\t.\tID=x;Is_circular=true', `x\t.\tCDS\t10\t15\t.\t+\t0\tID=c;${attrs}`];
  const result = attach(record(true), rows);
  expect(result.refusal).toBeUndefined();
  expect(result.warnings).toEqual([]);
  expect(byId(result.next[0], 'c')).toMatchObject({ segments: [{ start: 9, end: 12 }, { start: 0, end: 3 }], remoteParts: [{ index: 2, start: 4, end: 7 }] });
});

it('keeps private ranks and remote intervals on a declared row covering exactly one turn', () => {
  const attrs = 'insdc_written_order=1,0;insdc_interval_strands=true;insdc_remote=2:J00194.1:5..7';
  const result = attach(record(true), declared([`x\t.\tmisc_feature\t2\t13\t.\t+\t.\tID=m;${attrs}`]));
  expect(result.warnings).toEqual([]);
  expect(byId(result.next[0], 'm')).toMatchObject({ writtenOrder: [1, 0], remoteParts: [{ index: 2, start: 4, end: 7 }] });
});

it('keeps a written insdc_parent_strand when an undeclared row is split, as the declared path does', () => {
  // Rows + and - tie, so only the attribute says the parent is +; the split adds a second - piece.
  const attrs = 'ID=j;insdc_interval_strands=true;insdc_parent_strand=%2B';
  const rows = [`x\t.\tgene\t5\t7\t.\t+\t.\t${attrs}`, `x\t.\tgene\t10\t15\t.\t-\t.\t${attrs}`];
  const undeclared = byId(attach(record(true), rows).next[0], 'j');
  expect(undeclared.strand).toBe(1);
  expect(undeclared.metadata?._gffParentStrand).toBeUndefined();
  expect(undeclared).toEqual(byId(attach(record(true), declared(rows)).next[0], 'j'));
});

it('reads an extended row on a circular record even when the landmark says Is_circular=false', () => {
  // GFF3 1.26 defines only the true flag; CLC Genomics Workbench takes topology from the reference sequence.
  const result = attach(record(true), ['x\t.\tregion\t1\t12\t.\t+\t.\tID=x;Is_circular=false', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']);
  expect(result.refusal).toBeUndefined();
  expect(extractCodingSequence(byId(result.next[0], 'c'), result.next[0].sequence, { isCircular: true }).codingSeq).toBe('ATGAAA');
});

it('writes a row covering exactly one turn back as one extended row with its range', () => {
  const result = attach(record(true), declared(['x\t.\tgene\t2\t13\t.\t+\t.\tID=g;end_range=13,.']));
  const exported = exportToGff3(result.next);
  const row = exported.text.split('\n').filter(line => line.includes('\tgene\t'));
  expect(row).toHaveLength(1);
  expect(row[0]).toMatch(/\tgene\t2\t13\t/);
  expect(row[0]).toContain('end_range=13,.');
});

it('writes Is_circular only on the landmark row, so an edited declaring feature re-imports', () => {
  const loaded = attach(record(true), ['x\t.\tchromosome\t1\t12\t.\t.\t.\tID=c;Is_circular=true']).next;
  const edited = [{ ...loaded[0], features: loaded[0].features.map(feature => ({ ...feature, end: 8, segments: [{ start: 0, end: 8 }] })) }];
  const text = exportToGff3(edited).text;
  expect(text.split('\n').filter(line => line.includes('Is_circular=true'))).toEqual([expect.stringMatching(/\tregion\t1\t12\t/)]);
  const response = handleBioMessage({ type: 'PARSE_ANNOTATIONS', filename: 'x.gff3', content: text });
  if (response.type !== 'ANNOTATIONS_SUCCESS') throw new Error(JSON.stringify(response));
  expect(applyAnnotationsReply([record(true)], response).refusal).toBeUndefined();
});

it('reads ##sequence-region with trailing space and refuses a second, different one', () => {
  expect(attach(record(true), ['##sequence-region x 2 12 ', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c']).refusal)
    .toBe('GFF3 landmark x has ##sequence-region 2..12, but sequence x has 12 bases, so rows ending past base 12 cannot be read as origin crossings: c.');
  expect(parse(['##sequence-region x 2 12', '##sequence-region x 1 12', 'x\t.\tCDS\t10\t15\t.\t+\t0\tID=c'])).toMatchObject({
    type: 'ERROR', error: 'GFF3 line 3: a second ##sequence-region for x gives 1..12, but an earlier one gives 2..12.',
  });
});

it('keeps the two rows of an order() feature that covers the whole circle', () => {
  const rows = ['x\t.\tmisc_feature\t9\t12\t.\t+\t.\tID=o;part=1;insdc_operator=order', 'x\t.\tmisc_feature\t1\t8\t.\t+\t.\tID=o;part=2;insdc_operator=order'];
  const result = attach(record(true), declared(rows));
  expect(byId(result.next[0], 'o')).toMatchObject({ operator: 'order', segments: [{ start: 8, end: 12 }, { start: 0, end: 8 }] });
  const exported = exportToGff3(result.next).text.split('\n').filter(line => line.includes('Name=o;'));
  expect(exported.map(line => line.split('\t').slice(3, 5).join('..'))).toEqual(['9..12', '1..8']);
  // A feature saved before `operator` existed carries order() only in its location text.
  const legacy = [{ ...result.next[0], features: result.next[0].features.map(f => f.metadata?.ID === 'o' ? { ...f, operator: undefined, locationString: 'order(9..12,1..8)' } : f) }];
  expect(exportToGff3(legacy).text.split('\n').filter(line => line.includes('Name=o;'))).toHaveLength(2);
  const response = handleBioMessage({ type: 'PARSE_ANNOTATIONS', filename: 'x.gff3', content: exportToGff3(result.next).text });
  if (response.type !== 'ANNOTATIONS_SUCCESS') throw new Error(JSON.stringify(response));
  expect(applyAnnotationsReply([record(true)], response).warnings).toEqual([]);
});
