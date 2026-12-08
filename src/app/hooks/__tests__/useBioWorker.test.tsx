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

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@/src/app/testing/renderHarness';
import { createDeferredWorker } from '@/src/app/testing/deferredWorker';
import { handleBioMessage } from '@/src/workers/handlers/bio';
import type { SeqRecord } from '@/src/domain/bio/types';
import { importDetails } from '@/src/app/logic/genbankImport';
import { useBioWorker } from '../useBioWorker';

const DeferredWorker = createDeferredWorker(handleBioMessage);
const original: SeqRecord = { id: 'original', name: 'original', sequence: 'AAAA', alignedSequence: 'AAAA', features: [] };
const replacement: SeqRecord = { id: 'replacement', name: 'replacement', sequence: 'CCCC', alignedSequence: 'CCCC', features: [] };

beforeEach(() => {
  DeferredWorker.instances = [];
  vi.stubGlobal('Worker', DeferredWorker);
});
afterEach(() => vi.unstubAllGlobals());

const gb = (id = 'A', unit = 'bp', residues = 'acgt', qualifiers = '') => `LOCUS ${id} 4 ${unit} DNA\nACCESSION   AB123\nVERSION     AB123.1\nFEATURES\n     CDS             1..4\n${qualifiers}ORIGIN\n 1 ${residues}\n//`;
const warning = '                     /codon_start=4\n';

function gated() {
  let revision = 0;
  let locked = false;
  const log = vi.fn();
  const mismatch = vi.fn();
  const hook = renderHook(() => useBioWorker(log, { getWorkspaceRevision: () => revision, isAlignmentLocked: () => locked, onMismatch: mismatch }));
  const worker = DeferredWorker.instances.at(-1)!;
  const send = (content: string, filename = 'file.fa', genbank = false, incomingCategory: 'protein' | 'nucleotide' = content.includes('MEFW') ? 'protein' : 'nucleotide') => {
    const promise = hook.result.current.requestBio({ type: genbank ? 'PARSE_GENBANK' : 'PARSE_FASTA', filename, content, workspaceRevision: revision,
      incomingCategory });
    return { promise, index: worker.requests.length - 1 };
  };
  return { ...hook, worker, send, log, mismatch, replace: () => { revision++; }, lock: () => { locked = true; } };
}

function setup() {
  const h = gated();
  act(() => h.result.current.setRecords([original]));
  return h;
}

describe('deferred bio processing', () => {
  it.each(['clear', 'hide all'] as const)('keeps display and consensus empty after %s with processing in flight', action => {
    const h = setup();
    act(() => h.worker.release(0));
    expect(h.result.current.transposedRecords.map(r => r.id)).toEqual(['original']);
    expect(h.result.current.consensus).toBe('AAAA');
    act(() => h.result.current.setRecords([{ ...original, sequence: 'GGGG', alignedSequence: 'GGGG' }]));
    act(() => h.result.current.setRecords(action === 'clear' ? [] : [{ ...original, visible: false }]));
    expect(h.result.current.transposedRecords).toEqual([]);
    expect(h.result.current.consensus).toBe('');
    expect(h.result.current.isProcessing).toBe(false);
    const logCount = h.log.mock.calls.length;
    act(() => h.worker.release(1));
    expect(h.result.current.transposedRecords).toEqual([]);
    expect(h.result.current.consensus).toBe('');
    expect(h.result.current.isProcessing).toBe(false);
    expect(h.log).toHaveBeenCalledTimes(logCount);
  });

  it('keeps the newer processing result when replies arrive out of order after a record edit', () => {
    const h = setup();
    act(() => h.result.current.setRecords([{ ...original, sequence: 'CCCC', alignedSequence: 'CCCC' }]));
    act(() => h.worker.release(1));
    expect(h.result.current.transposedRecords[0].sequence).toBe('CCCC');
    expect(h.result.current.consensus).toBe('CCCC');
    const logCount = h.log.mock.calls.length;
    act(() => h.worker.release(0));
    expect(h.result.current.transposedRecords[0].sequence).toBe('CCCC');
    expect(h.result.current.consensus).toBe('CCCC');
    expect(h.log).toHaveBeenCalledTimes(logCount);
  });

  it('ignores the old workspace while replacement processing is pending', () => {
    const h = setup();
    act(() => h.result.current.setRecords([replacement]));
    const logCount = h.log.mock.calls.length;
    act(() => h.worker.release(0));
    expect(h.result.current.transposedRecords).toEqual([]);
    expect(h.result.current.consensus).toBe('');
    expect(h.result.current.isProcessing).toBe(true);
    expect(h.log).toHaveBeenCalledTimes(logCount);
    act(() => h.worker.release(1));
    expect(h.result.current.transposedRecords.map(r => r.id)).toEqual(['replacement']);
    expect(h.result.current.consensus).toBe('CCCC');
    expect(h.result.current.isProcessing).toBe(false);
  });
});

describe('deferred bio processing across record identity and teardown', () => {
  it('invalidates processing immediately when records change before effects run', () => {
    const h = setup();
    const logCount = h.log.mock.calls.length;
    act(() => {
      h.result.current.setRecords([replacement]);
      h.worker.release(0);
    });
    expect(h.result.current.transposedRecords).toEqual([]);
    expect(h.result.current.consensus).toBe('');
    expect(h.log).toHaveBeenCalledTimes(logCount);
  });

  it('does not revive old processing when the previous record array is restored', () => {
    const h = setup();
    const previous = h.result.current.records;
    act(() => h.result.current.setRecords([replacement]));
    act(() => h.result.current.setRecords(previous));
    const logCount = h.log.mock.calls.length;
    act(() => h.worker.release(0));
    expect(h.result.current.transposedRecords).toEqual([]);
    expect(h.result.current.consensus).toBe('');
    expect(h.result.current.isProcessing).toBe(true);
    expect(h.log).toHaveBeenCalledTimes(logCount);
    act(() => h.worker.release(2));
    expect(h.result.current.consensus).toBe('AAAA');
  });

  it('ignores a stale processing error while a newer request is pending', () => {
    const h = setup();
    act(() => h.result.current.setRecords([replacement]));
    const logCount = h.log.mock.calls.length;
    act(() => h.worker.release(0, { type: 'ERROR', requestId: h.worker.requests[0].requestId, error: 'old failure' }));
    expect(h.result.current.isProcessing).toBe(true);
    expect(h.log).toHaveBeenCalledTimes(logCount);
    act(() => h.worker.release(1));
    expect(h.result.current.consensus).toBe('CCCC');
  });

  it('terminates on unmount, rejects pending requests and ignores queued callbacks', async () => {
    const h = setup();
    const queuedProcessing = h.worker.queueResponse(0);
    const pending = h.result.current.requestBio({ type: 'PARSE_FASTA', filename: 'new.fa', content: '>new\nCCCC' });
    const rejected = expect(pending).rejects.toThrow('Worker terminated.');
    const queuedParse = h.worker.queueResponse(1);
    const queuedError = h.worker.onerror;
    const logCount = h.log.mock.calls.length;
    h.unmount();
    await rejected;
    expect(h.worker.terminationCount).toBe(1);
    expect(h.result.current.bioWorkerRef.current).toBeNull();
    act(() => {
      queuedProcessing();
      queuedParse();
      queuedError?.({ message: 'late failure' } as ErrorEvent);
    });
    expect(h.log).toHaveBeenCalledTimes(logCount);
    await expect(h.result.current.requestBio({ type: 'PROCESS_RECORDS', records: [] })).rejects.toThrow('unavailable');
  });
});

describe('gap confirmation ownership', () => {
  it('holds a response, commits to current records once, and settles its ID map', async () => {
    const h = setup();
    const promise = h.result.current.requestBio({ type: 'PARSE_FASTA', filename: 'a.fa', content: '>a\nAC..GT' });
    act(() => h.worker.release(1));
    expect(h.result.current.records.map(r => r.id)).toEqual(['original']);
    expect(h.result.current.pendingConfirmations).toEqual([{ token: 1, fileName: 'a.fa', records: [{ id: 'a', removed: 2 }] }]);
    act(() => h.result.current.setRecords(previous => [...previous, replacement]));
    act(() => h.result.current.confirmGapRemoval(1, true));
    act(() => h.result.current.confirmGapRemoval(1, true));
    await expect(promise).resolves.toMatchObject({ idMap: { a: 'a' } });
    expect(h.result.current.records.map(r => [r.id, r.sequence])).toEqual([['original', 'AAAA'], ['replacement', 'CCCC'], ['a', 'ACGT']]);
    expect(h.result.current.pendingConfirmations).toEqual([]);
  });
  it('queues in arrival order and declines every ID without rejecting', async () => {
    const h = setup();
    const first = h.result.current.requestBio({ type: 'PARSE_FASTA', filename: 'a.fa', content: '>a\nAC-GT\n>b\nA--C' });
    const second = h.result.current.requestBio({ type: 'PARSE_FASTA', filename: 'c.fa', content: '>c\nAC-GT' });
    act(() => { h.worker.release(1); h.worker.release(2); });
    expect(h.result.current.pendingConfirmations.map(e => e.fileName)).toEqual(['a.fa', 'c.fa']);
    act(() => h.result.current.confirmGapRemoval(1, false));
    await expect(first).resolves.toMatchObject({ idMap: { a: null, b: null } });
    expect(h.log).toHaveBeenCalledWith('a.fa was not loaded: gap removal declined');
    act(() => h.result.current.confirmGapRemoval(2, false));
    await second;
    expect(h.result.current.records).toEqual([original]);
  });
  it.each(['>a\nACGT\n>b\n---', '>a\nAC-GT\n>b\n'])('settles no-residue refusals as handled', async content => {
    const h = setup();
    const promise = h.result.current.requestBio({ type: 'PARSE_FASTA', filename: 'bad.fa', content });
    act(() => h.worker.release(1));
    await expect(promise).resolves.toMatchObject({ idMap: { a: null, b: null } });
    expect(h.result.current.records).toEqual([original]);
    expect(h.result.current.pendingConfirmations).toEqual([]);
  });
});

describe('import commit gates', () => {
  it.each([false, true])('accepts protein FASTA into empty workspace, gaps=%s', async gaps => {
    const h = gated();
    const { promise, index } = h.send(gaps ? '>p\nMEFW--' : '>p\nMEFW');
    act(() => h.worker.release(index));
    if (gaps) act(() => h.result.current.confirmGapRemoval(1, true));
    await expect(promise).resolves.toMatchObject({ idMap: { p: 'p' } });
    expect(h.result.current.records[0].sequence).toBe('MEFW');
  });
  it('accepts a protein GenBank into an empty workspace', async () => {
    const h = gated();
    const { promise, index } = h.send('LOCUS       p 4 aa linear\nORIGIN\n        1 MEFW\n//', 'p.gb', true);
    act(() => h.worker.release(index));
    await expect(promise).resolves.toMatchObject({ idMap: { p: 'p' } });
    expect(h.result.current.records[0].sequence).toBe('MEFW');
  });
  it('refuses a gap-free late response when alignment locks', async () => {
    const h = gated();
    const { promise, index } = h.send('>a\nACGT');
    h.lock();
    act(() => h.worker.release(index));
    await expect(promise).resolves.toMatchObject({ idMap: { a: null } });
    expect(h.result.current.records).toEqual([]);
    expect(h.log).toHaveBeenCalledWith('file.fa was not loaded: the workspace is locked');
  });
  it.each([false, true])('checks the current molecule category on every commit, GenBank=%s', async genbank => {
    const h = gated();
    const protein = h.send('>p\nMEFW--', 'p.fa');
    const dna = h.send(genbank ? 'LOCUS       a 4 bp DNA linear\nORIGIN\n        1 acgt\n//' : '>a\nACGT', 'a.file', genbank);
    act(() => h.worker.release(protein.index));
    act(() => h.worker.release(dna.index));
    await dna.promise;
    act(() => h.result.current.confirmGapRemoval(1, true));
    await expect(protein.promise).resolves.toMatchObject({ idMap: { p: null } });
    expect(h.result.current.records.map(r => r.id)).toEqual(['a']);
    expect(h.mismatch).toHaveBeenCalledWith({ incoming: 'protein', loaded: 'nucleotide', fileName: 'p.fa' });
  });
  it.each([false, true])('refuses the later DNA response after protein confirmation, GenBank=%s', async genbank => {
    const h = gated();
    const protein = h.send('>p\nMEFW--', 'p.fa');
    const dna = h.send(genbank ? 'LOCUS       a 4 bp DNA linear\nORIGIN\n        1 acgt\n//' : '>a\nACGT', 'a.file', genbank);
    act(() => { h.worker.release(protein.index); });
    act(() => h.result.current.confirmGapRemoval(1, true));
    await protein.promise;
    act(() => h.worker.release(dna.index));
    await expect(dna.promise).resolves.toMatchObject({ idMap: { a: null } });
    expect(h.result.current.records.map(r => r.id)).toEqual(['p']);
  });
  it.each(['before response', 'while queued'] as const)('rejects replacement %s and never queues or commits stale records', async timing => {
    const h = gated();
    const { promise, index } = h.send('>a\nAC--GT');
    const rejected = expect(promise).rejects.toThrow('the workspace was replaced');
    if (timing === 'while queued') act(() => h.worker.release(index));
    h.replace();
    if (timing === 'before response') act(() => h.worker.release(index));
    else h.rerender();
    act(() => h.result.current.confirmGapRemoval(1, true));
    await rejected;
    expect(h.result.current.records).toEqual([]);
    expect(h.result.current.pendingConfirmations).toEqual([]);
    expect(h.log).toHaveBeenCalledWith('file.fa was not loaded: the workspace was replaced');
  });
  it('clears and logs queued files on worker failure', async () => {
    const h = gated();
    const a = h.send('>a\nAC-GT', 'a.fa');
    const b = h.send('>b\nAC-GT', 'b.fa');
    const errors = [expect(a.promise).rejects.toThrow('failed'), expect(b.promise).rejects.toThrow('failed')];
    act(() => { h.worker.release(a.index); h.worker.release(b.index); });
    act(() => h.worker.onerror?.({ message: 'failed' } as ErrorEvent));
    await Promise.all(errors);
    expect(h.result.current.pendingConfirmations).toEqual([]);
    expect(h.log).toHaveBeenCalledWith('a.fa was not loaded: failed');
    expect(h.log).toHaveBeenCalledWith('b.fa was not loaded: failed');
    act(() => h.result.current.confirmGapRemoval(1, true));
    expect(h.result.current.records).toEqual([]);
  });
});

it('settles an annotation lock refusal as handled with no annotations or details', async () => {
  const h = gated();
  act(() => h.result.current.setRecords([{ id: 'a', name: 'a', sequence: 'ACGT', features: [] }]));
  const promise = h.result.current.requestBio({ type: 'PARSE_ANNOTATIONS', filename: 'a.gff3',
    content: 'a\ts\tregion\t1\t4\t.\t+\t.\tgbkey=Src;host=human\na\ts\tgene\t1\t2\t.\t+\t.\tID=forbidden', idMap: { a: 'a' } });
  const index = h.worker.requests.length - 1;
  h.lock();
  act(() => h.worker.release(index));
  const response = await promise;
  expect(response).toMatchObject({ type: 'ANNOTATIONS_SUCCESS', idMap: { a: 'a' } });
  if (response === 'stale' || response.type !== 'ANNOTATIONS_SUCCESS') throw new Error('Expected handled annotation refusal');
  expect(response.annotations).toEqual({});
  expect(response.details).toEqual({});
  expect(h.result.current.records).toEqual([{ id: 'a', name: 'a', sequence: 'ACGT', features: [] }]);
  expect(h.log).toHaveBeenCalledWith('Annotations were not loaded: the workspace is locked');
});


it('logs unplaced track rows once per accepted processing result without mutating the source', () => {
  const h=setup();
  const source={...original,tracks:[{id:'q',name:'Coverage',data:[{start:0,end:1,value:2},{start:1,end:99,value:7}]}]};
  act(()=>h.result.current.setRecords([source]));
  act(()=>h.worker.release(1));
  expect(h.log.mock.calls.filter(([message])=>message.startsWith('Track Coverage:'))).toEqual([['Track Coverage: 1 of 2 intervals not drawn (2: out-of-range).']]);
  expect(h.result.current.records[0]).toBe(source);
  expect(h.result.current.records[0].displayTracks).toBeUndefined();
});

it('refuses a malformed GFF3 attachment atomically and visibly through the real worker route', async () => {
  const h = setup();
  const records: SeqRecord[] = [{ id: 'a', name: 'a', sequence: 'ATGTGATAA', features: [] }, { id: 'b', name: 'b', sequence: 'ATGTGATAA', features: [] }];
  act(() => h.result.current.setRecords(records));
  const promise = h.result.current.requestBio({ type: 'PARSE_ANNOTATIONS', filename: 'bad.gff3', content: 'a\t.\tCDS\t1\t9\t.\t+\t0\tID=good;transl_except=(pos:4..6%2Caa:Sec)\nb\t.\tCDS\t1\t9\t.\t+\t0\tID=bad;transl_except=(pos:5..7%2Caa:Sec)' });
  const refused = expect(promise).rejects.toThrow(/CDS bad.*5\.\.7.*off-frame/);
  act(() => h.worker.release(h.worker.requests.length - 1));
  await refused;
  expect(h.result.current.records).toEqual(records);
  expect(h.log).toHaveBeenCalledWith(expect.stringMatching(/import refused.*CDS bad.*5\.\.7.*off-frame/));
  expect(h.log.mock.calls.flat().join(' ')).not.toContain('Annotation import complete');
});

it('refuses a bare transl_except after a valid GFF3 row without publishing either feature', async () => {
  const h = setup();
  const records: SeqRecord[] = [{ id: 'a', name: 'a', sequence: 'ATGTGATAA', features: [] }];
  act(() => h.result.current.setRecords(records));
  const promise = h.result.current.requestBio({ type: 'PARSE_ANNOTATIONS', filename: 'bad.gff3', content: 'a\t.\tCDS\t1\t9\t.\t+\t0\tID=good;transl_except=(pos:4..6%2Caa:Sec)\na\t.\tCDS\t1\t9\t.\t+\t0\tID=bad;transl_except' });
  const refused = expect(promise).rejects.toThrow(/CDS bad.*transl_except.*requires.*=/);
  act(() => h.worker.release(h.worker.requests.length - 1));
  await refused;
  expect(h.result.current.records).toEqual(records);
  expect(h.log).toHaveBeenCalledWith(expect.stringMatching(/CDS bad.*transl_except.*requires/));
  expect(h.log.mock.calls.flat().join(' ')).not.toContain('Annotation import complete');
});

it('logs a source bound that cannot be kept while accepting its GFF3 attachment', async () => {
  const h = setup();
  act(() => h.result.current.setRecords([{ id: 'x', name: 'x', sequence: 'ATGAAACCCTAA', features: [
    { type: 'source', name: 'source', start: 0, end: 6, strand: 1 },
    { type: 'source', name: 'source', start: 6, end: 11, strand: 1 },
  ] }]));
  const pending = h.result.current.requestBio({ type: 'PARSE_ANNOTATIONS', filename: 'x.gff3',
    content: '##gff-version 3\nx\t.\tregion\t1\t12\t.\t+\t.\tID=landmark;gbkey=Src;partial=true;end_range=12,.\n' });
  act(() => h.worker.release(h.worker.requests.length - 1));
  expect(await pending).toMatchObject({ type: 'ANNOTATIONS_SUCCESS' });
  expect(h.log).toHaveBeenCalledWith('WARNING: x: Open source region end at base 12 could not be kept because no source interval ends there.');
});

it('logs the separate-interval notice when end-touching GFF3 rows attach to a circular record', async () => {
  const h = setup();
  act(() => h.result.current.setRecords([{ id: 'circle', name: 'circle', sequence: 'ATGCCCAAATAA', isCircular: true, features: [] }]));
  const content = [
    'circle\t.\tCDS\t1\t3\t.\t+\t0\tID=end-touching',
    'circle\t.\tCDS\t7\t12\t.\t+\t0\tID=end-touching',
  ].join('\n');
  const pending = h.result.current.requestBio({ type: 'PARSE_ANNOTATIONS', filename: 'circle.gff3', content });
  await act(async () => {
    h.worker.release(h.worker.requests.length - 1);
    await pending;
  });
  expect(h.result.current.records[0].features).toHaveLength(1);
  expect(h.log).toHaveBeenCalledWith(expect.stringMatching(/^WARNING: circle: end-touching .* read as separate intervals/));
});

it('logs a GFF3 ordering notice when only the attached workspace record declares circularity', async () => {
  const h = setup();
  act(() => h.result.current.setRecords([{ id: 'workspace-circle', name: 'circle', sequence: 'GTAACCATGAAAGGG', isCircular: true, features: [] }]));
  const pending = h.result.current.requestBio({
    type: 'PARSE_ANNOTATIONS', filename: 'circle.gff3', idMap: { circle: 'workspace-circle' },
    content: [
      'circle\t.\tCDS\t7\t12\t.\t+\t0\tID=c',
      'circle\t.\tCDS\t2\t4\t.\t+\t0\tID=c',
    ].join('\n'),
  });
  await act(async () => {
    h.worker.release(h.worker.requests.length - 1);
    await pending;
  });
  expect(h.result.current.records[0].features.filter(feature => feature.type === 'CDS')).toHaveLength(1);
  expect(h.log).toHaveBeenCalledWith(expect.stringMatching(/^WARNING: workspace-circle: c: .*coordinate order/));
});

describe('session-type refusals', () => {
  const peptideGenBank = 'LOCUS       P1                         4 aa            linear   PRI 01-JAN-2020\nORIGIN\n        1 meep\n//\n';
  const dnaGenBank = 'LOCUS       D1 4 bp DNA linear\nORIGIN\n        1 acgt\n//\n';

  it.each([
    ['a peptide file in a nucleotide workspace', peptideGenBank, [original], { P1: null }, 'category-mismatch', /contains protein records/],
    ['a mixed file in an empty workspace', dnaGenBank + peptideGenBank, [], { D1: null, P1: null }, 'molecule-mixture', /mixes protein and nucleotide/],
  ] as const)('refuses GenBank %s, blocks its IDs, and keeps diagnostics until dismissed', async (_case, content, before, idMap, code, message) => {
    const h = gated();
    act(() => h.result.current.setRecords([...before]));
    const { promise, index } = h.send(content, 'in.gb', true);
    act(() => h.worker.release(index));
    await expect(promise).resolves.toMatchObject({ type: 'PARSE_REFUSED', idMap });
    expect(h.result.current.records).toEqual(before);
    expect(h.mismatch).not.toHaveBeenCalled();
    expect(h.result.current.genBankRefusals).toEqual([expect.objectContaining({ filename: 'in.gb', findings: [
      expect.objectContaining({ code, message: expect.stringMatching(message) }),
    ] })]);
    act(() => h.result.current.dismissGenBankRefusals());
    expect(h.result.current.genBankRefusals).toEqual([]);
  });

  it('fails a mixed FASTA request and reports its mismatch without offering gap removal', async () => {
    const h = gated();
    act(() => h.result.current.setRecords([original]));
    const { promise, index } = h.send('>d\nAC--GT\n>p\nMEEPQ\n', 'mixed.fa');
    const rejection = expect(promise).rejects.toThrow('mixed.fa was not loaded.');
    act(() => h.worker.release(index));
    await rejection;
    expect(h.result.current.records).toEqual([original]);
    expect(h.result.current.pendingConfirmations).toHaveLength(0);
    expect(h.mismatch).toHaveBeenCalledWith({ incoming: 'mixed', loaded: 'nucleotide', fileName: 'mixed.fa' });
  });
});

function setupGenbank() {
  const h = gated();
  return {
    ...h,
    send: (content: string, filename = 'input.gb') => h.send(content, filename, true, 'protein'),
    replace: () => { h.replace(); h.rerender(); },
  };
}

it('commits the validated unit category, carries notes, and clears notes on removal or explicit clear', async () => {
  const h = setupGenbank();
  act(() => h.result.current.setRecords([{ id: 'existing', name: 'existing', sequence: 'ACGT', features: [] }]));
  const a = h.send(gb('AA', 'bp', 'acgt', warning));
  act(() => h.worker.release(a.index));
  await expect(a.promise).resolves.toMatchObject({ idMap: { AA: 'AA' }, incomingCategory: 'nucleotide' });
  expect(h.result.current.importNotes[0].findings[0].code).toBe('invalid-frame');
  expect(h.log).toHaveBeenCalledWith(expect.stringContaining('input.gb opened with 1 import notes'));
  act(() => h.result.current.setRecords(h.result.current.records.filter(r => r.id !== 'AA')));
  expect(h.result.current.importNotes).toEqual([]);
  const b = h.send(gb('B', 'bp', 'acgt', warning)); act(() => h.worker.release(b.index)); await b.promise;
  act(() => h.result.current.clearImportNotes());
  expect(h.result.current.importNotes).toEqual([]);
  expect(h.mismatch).not.toHaveBeenCalled();
});
it.each([false, true])('accumulates complete refused files in arrival order, reversed=%s', async reverse => {
  const h = setupGenbank();
  act(() => h.result.current.setRecords([{ id: 'dna', name: 'dna', sequence: 'ACGT', features: [] }]));
  const files = [h.send(gb('foo;bar', 'aa', 'MEF'), 'bad.gb'), h.send(gb('B', 'aa', 'MEF'), 'other.gb')];
  for (const entry of reverse ? [...files].reverse() : files) act(() => h.worker.release(entry.index));
  await expect(files[0].promise).resolves.toMatchObject({ type: 'PARSE_REFUSED', idMap: { 'foo;bar': null, foo_bar: null, AB123: null, 'AB123.1': null } });
  await files[1].promise;
  expect(h.result.current.genBankRefusals.map(f => f.filename)).toEqual(reverse ? ['other.gb', 'bad.gb'] : ['bad.gb', 'other.gb']);
  expect(h.result.current.genBankRefusals.every(f => f.findings.some(p => p.code === 'length-mismatch') && f.findings.some(p => p.code === 'category-mismatch'))).toBe(true);
  expect(h.result.current.records.map(r => r.id)).toEqual(['dna']);
  expect(h.mismatch).not.toHaveBeenCalled();
  act(() => h.result.current.dismissGenBankRefusals()); expect(h.result.current.genBankRefusals).toEqual([]);
});
it.each(['refusal', 'notes'] as const)('rejects stale %s without diagnostics or a per-file diagnostic log', async kind => {
  const h = setupGenbank(); const a = h.send(gb('A', 'bp', kind === 'refusal' ? 'acg' : 'acgt', kind === 'notes' ? warning : ''));
  const rejected = expect(a.promise).rejects.toThrow('the workspace was replaced');
  h.replace(); act(() => h.worker.release(a.index)); await rejected;
  expect(h.result.current.genBankRefusals).toEqual([]); expect(h.result.current.importNotes).toEqual([]);
  expect(h.log.mock.calls).toEqual([['input.gb was not loaded: the workspace was replaced']]);
});
it('keeps lock refusal handled and hides validation diagnostics behind the lock', async () => {
  const h = setupGenbank(); const a = h.send(gb('foo;bar', 'bp', 'acg')); h.lock(); act(() => h.worker.release(a.index));
  await expect(a.promise).resolves.toMatchObject({ idMap: { 'foo;bar': null, foo_bar: null, AB123: null } });
  expect(h.result.current.genBankRefusals).toEqual([]); expect(h.result.current.records).toEqual([]);
  expect(h.log.mock.calls).toEqual([['input.gb was not loaded: the workspace is locked']]);
});
it('makes no category claim for an unreadable unit and records actual duplicate renaming', async () => {
  const h = setupGenbank(); const bad = h.send(gb('P', '???', 'MEFW')); act(() => h.worker.release(bad.index)); await bad.promise;
  expect(h.result.current.genBankRefusals[0].findings.map(f => f.code)).not.toContain('category-mismatch');
  const good = h.send(gb('X') + '\n' + gb('X')); act(() => h.worker.release(good.index)); await good.promise;
  expect(h.result.current.importNotes[0].findings[0].message).toContain('X_1');
});
it.each([false, true])('refuses the second category against the current committed workspace, proteinFirst=%s', async proteinFirst => {
  const h = setupGenbank(); const dna = h.send(gb('D'), 'dna.gb'), protein = h.send(gb('P', 'aa', 'MEFW'), 'protein.gb');
  const [first, second] = proteinFirst ? [protein, dna] : [dna, protein];
  act(() => h.worker.release(first.index)); await first.promise;
  act(() => h.worker.release(second.index)); await expect(second.promise).resolves.toMatchObject({ type: 'PARSE_REFUSED' });
  expect(h.result.current.records.map(r => r.id)).toEqual([proteinFirst ? 'P' : 'D']);
  expect(h.result.current.genBankRefusals[0].findings.map(f => f.code)).toContain('category-mismatch');
});

it('carries the curated mismatch through import notes, copied details and the activity log', async () => {
  const h = setupGenbank();
  const record = (id: string, protein: string) => `LOCUS       ${id} 9 bp DNA linear
FEATURES             Location/Qualifiers
     CDS             1..9
                     /gene="coding"
                     /translation="${protein}"
ORIGIN
        1 atgaaataa
//
`;
  const request = h.send(record('Curated', 'MQ') + record('Matching', 'MK'), 'proteins.gb');
  act(() => h.worker.release(request.index));
  const result = await request.promise;
  expect(result).toMatchObject({ type: 'PARSE_SUCCESS', findings: [
    { tier: 'warning', code: 'translation-mismatch', record: { index: 1, name: 'Curated' }, feature: { key: 'CDS', name: 'coding' } },
  ] });
  expect(h.result.current.records[0].features[0].metadata?.translation).toBe('MQ');
  expect(importDetails(h.result.current.importNotes)).toContain('Record 1 (Curated) / CDS coding: Stored /translation differs from the DNA-derived protein.');
  expect(h.log).toHaveBeenCalledWith(expect.stringContaining('1 import notes (translation-mismatch)'));
});

it.each([['the worker notices', true], ['the per-CDS fallback', false]])('logs code-break notices in record and feature order from %s', async (_name, withNotices) => {
  const h = setupGenbank();
  const record = (id: string, features: string) => `LOCUS       ${id} 9 bp DNA linear
FEATURES             Location/Qualifiers
${features}ORIGIN
        1 atgtgataa
//
`;
  const cds = (name: string, qualifiers: string) => `     CDS             1..9\n                     /gene="${name}"\n${qualifiers}`;
  const content = record('First', cds('a', '                     /transl_except=(pos:4..6,aa:OTHER)\n')
    + cds('b', '                     /transl_table=999\n                     /transl_except=(pos:4..6,aa:Sec)\n'))
    + record('Second', cds('c', '                     /transl_except=(pos:7..9,aa:OTHER)\n'));
  const request = h.send(content, 'codebreaks.gb');
  const response = handleBioMessage(h.worker.requests[request.index]);
  if (response.type !== 'PARSE_SUCCESS') throw new Error('Expected the code breaks to be importable');
  if (withNotices) expect(response.codeBreakNotices).toHaveLength(3);
  else delete response.codeBreakNotices;
  act(() => h.worker.release(request.index, response));
  await request.promise;
  expect(h.log).toHaveBeenCalledWith('WARNING: CDS a, /transl_except occurrence 0 "(pos:4..6,aa:OTHER)": applied: OTHER/Xaa requires an explanatory note; '
    + 'CDS b, /transl_except occurrence 0 "(pos:4..6,aa:Sec)": translation unavailable: invalid-code; '
    + 'CDS c, /transl_except occurrence 0 "(pos:7..9,aa:OTHER)": applied: OTHER/Xaa requires an explanatory note');
});
