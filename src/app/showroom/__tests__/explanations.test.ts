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

import { expect, it } from 'vitest';
import { explanationBody } from '../explanations';

it('export-save names the chosen file, its format and the sequence count', () => {
  const vars = { fileName: 'demo.gb', format: 'GenBank', count: 4 };
  expect(explanationBody('export-save', vars)).toContain('demo.gb, a GenBank file of these 4 sequences');
  expect(explanationBody('export-save', { fileName: 'one.fasta', format: 'FASTA', count: 1 })).toContain('one.fasta, a FASTA file of this sequence');
});
