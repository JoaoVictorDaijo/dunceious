---
title: "Feature locations: one canonical INSDC location tree"
status: proposed
date: 2026-12-08
areas: ["locations", "genbank", "gff3", "project", "selection", "translation", "editor", "viewer"]
prs: [347]
issues: [316, 307, 332, 231, 246]
superseded_by: null
summary: "A feature's location is stored only as a checked INSDC location tree (site, base, span, remote, bond, opaque bond, join, order, complement, with partial markers and NCBI ambiguity ranges on each boundary); envelope, evaluation-ordered parts, written order, strand, operator, GFF3 rows and INSDC text are pure functions of it, and every writer's output must read back through the one reader to the same tree."
---
# Feature locations: one canonical INSDC location tree — design

## Decision and scope

The owner chose option A of [#316](https://github.com/JoaoVictorDaijo/dunceious/issues/316) on
2026-11-18: one canonical INSDC location tree is the only stored geometry. The envelope,
evaluation-ordered segments, written order, feature strand and operator become pure functions of
the tree. GenBank and GFF3 codecs, the project file, selection clipping, translation and the
editor all go through it.

This spec settles the four points that decision left open:

1. the node types and where partial markers and NCBI `start_range`/`end_range` ranges live
   ([Model](#model));
2. the project-file migration ([Project file](#project-file-format-3-and-migration));
3. the order of the rewrite, in PR-sized steps ([Rewrite order](#rewrite-order));
4. the independent oracles, checked against their sources ([Oracles](#oracles)).

It also records the study #316 asks for: every reader and writer of today's location fields and
the invariants each assumes ([Study](#study-readers-and-writers-today)), the location contract
written down once ([Contract](#the-location-contract)), and the read-back rule
([Read-back](#the-read-back-rule)).

The design changes how a location is stored, not which locations Dunceious accepts. Every form
the GenBank import validation accepts or refuses today keeps that verdict. The results this design
changes on purpose are listed in [Result changes](#result-changes).

Code was read at `develop`
[`33bf3aa`](https://github.com/JoaoVictorDaijo/dunceious/tree/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d).
Its non-test sources are identical to `39f5248`, the merge of PR #331.

## Usage, recovery and size

**Who uses it.** Every feature on every record goes through location code: import, drawing,
details, translation, selection export, alignment display, GenBank, GFF3 and project export.
Scientists read the coordinates, sequences and proteins as evidence. Multi-interval,
origin-crossing, partial and mixed-strand features are a minority of features, but common in
bacterial, organelle and viral records, the records Dunceious is used for.

**What repairs a wrong outcome today.** A user who notices can re-import the source file. Nothing
repairs a wrong protein or span the user does not notice, and nothing repairs a project file whose
stored geometry was rewritten. The six #313 review rounds found defects of that kind:
silent, plausible, and in the same modules.

**Size.** A rewrite of the location core (`src/domain/bio/` location modules), both codecs'
location handling, the project file's location section, selection clipping and the editor's
geometry. Roughly 40 non-test source files read a location field today. The rewrite is split
into nine PRs, the corpus PR first, each reviewable alone, using expand and contract (add the tree,
move readers over, drop the old fields).

## Standards

Governing documents, read from the pinned copies (`pnpm standards:fetch`):

- **INSDC Feature Table Definition 11.4, §3.4** (`insdc-ft`):
  - §3.4.2.1 lists the descriptors: "(a) a single base number (b) a site between two indicated
    adjoining bases (c) a single base chosen from within a specified range of bases (not allowed
    for new entries) (d) the base numbers delimiting a sequence span (e) a remote entry identifier
    followed by a local location descriptor (i.e., a-d)".
  - Sites: "The permitted formats for this descriptor are n^n+1 (for example 55^56), or, for
    circular molecules, n^1, where "n" is the full length of the molecule".
  - Partial ends: "The '<' and '>' symbols may be used with the starting and ending base numbers
    to indicate that an end point is beyond the specified base number."
  - Form (c): "it is illegal to use "a single base from a range" (c) either on its own or in
    combination with the "sequence span" (d) descriptor for newly created entries."
  - §3.4.2.2 operators: `complement`, `join` ("joined (placed end-to-end) to form one contiguous
    sequence"), `order` ("nothing is implied about the reasonableness about joining them"), and
    "combinations of "join" and "order" within the same location (nested operators) are illegal."
  - §3.4.2: "Base locations beyond the range of the presented sequence may not be used in
    location descriptors, the only exception being location in a remote entry".
- **GFF3 1.26** (`gff3`): 1-based inclusive `start ≤ end`; an origin-crossing feature sets
  "end = the position of the end + the length of the landmark feature"; the landmark carries
  `Is_circular=true`; "All lines that share an ID must collectively represent a single feature";
  CDS rows "MUST have have a defined phase field"; zero-length features have start = end.
- **NCBI GFF3 unofficial attributes**
  ([about NCBI GFF3](https://www.ncbi.nlm.nih.gov/datasets/docs/v2/reference-docs/file-formats/annotation-files/about-ncbi-gff3/#unofficial-attributes),
  read 2026-12-08): `start_range`/`end_range` are "two integers (or a '.' for an unknown value)
  separated by a comma, where the two values indicate the range of ambiguity for that boundary";
  "The start_range attribute applies to column 4, and end_range applies to column 5." `partial`
  "Indicates that the feature is considered to be partial, either internally or at one or both
  ends." `part=X/Y` gives the row order.
- **Recorded rules:** [LOC-1 to LOC-8](../standards/locations.md),
  [FMT-9](../standards/formats.md#fmt-9-gff3-attachment-to-the-named-landmark),
  [FMT-11](../standards/formats.md#fmt-11-strand-relative-gff3-cds-phase),
  [FMT-14](../standards/formats.md#fmt-14-private-project-schema), and the owner decisions of
  2026-11-06 recorded in [the operator, sites and remote spec](2026-11-06-locations-operator-sites-remote.md).

## Oracles

Both oracles #316 names were checked against their sources on 2026-12-08. Neither is installed in
this environment, so **no run was made for this spec**; the checks below come from their source
code and documentation.

### Biopython 1.88 (GenBank reader, `CompoundLocation`)

Biopython 1.88 (PyPI, released 2026-08-06) is the current release and the version the existing
conformance results pin (`docs/standards/conformance/result-biopython-1.88.txt`). Read from
[`Bio/SeqFeature.py`](https://github.com/biopython/biopython/blob/biopython-188/Bio/SeqFeature.py)
and [`Bio/SeqIO/InsdcIO.py`](https://github.com/biopython/biopython/blob/biopython-188/Bio/SeqIO/InsdcIO.py)
at tag `biopython-188`:

- **One stored structure, but flat, not a tree.** `Location.fromstring` returns a
  `SimpleLocation` or a `CompoundLocation(parts, operator)`. `parts` is a flat list of
  `SimpleLocation`s, each with its own `strand` and optional `ref` (the remote accession), in
  evaluation order: for `complement(join(...))` the parts are reversed and all get strand −1.
  `start` and `end` are derived (minimum and maximum of the parts). #316's comparison holds in
  part: Biopython keeps one source of truth with derived envelope and strand, but it stores the
  evaluated list, not the written tree.
- **It rejects nested complements.** For a `complement()` inside `complement(join(...))`,
  `Location.fromstring` raises "double complement" and the GenBank parser turns that into a parser
  warning and a location of `None` (`result-biopython-1.88.txt`), so J4, J5 and W2 have no
  Biopython result (already recorded in the conformance README). The written order of a nested location cannot be compared with Biopython.
- **Positions.** `ExactPosition`, `BeforePosition` (`<`), `AfterPosition` (`>`),
  `WithinPosition` (`(a.b)`), `OneOfPosition`, `BetweenPosition`. `10^11` reads as
  `SimpleLocation(10, 10)` and `1000^1` on a circular 1000-base record as `(1000, 1000)`.
- **Mixed strands.** `CompoundLocation.strand` is `None` when the parts' strands differ.
- **Writer convention.** `_insdc_location_string` writes a compound location whose strand is −1 as
  `complement(op(reversed parts))`, and any other as `op(...)` with `complement()` around each
  minus part. A one-base exact span is written as `n`, a zero-length one as `n^n+1` or `len^1`.
- `SeqFeature.extract` needs the referenced records for remote parts; its docs say only `join`
  compounds are supported, while the pinned O1 result shows it concatenating an `order()`.
- **Where it differs from the recorded rules.** A one-item `join(x)`/`order(x)` comes back as a
  plain `SimpleLocation` with no operator (`fromstring`, "if len(locs) == 1: return loc"), and the
  `between` branch accepts `n^1` for `n` equal to the given length without checking topology.
  LOC-2 (`locations.md:58-60`), LOC-5 and today's parser, which keeps a one-item operator
  (`locationParser.ts:137-141`), govern those cases.

**Use as oracle:** for every location Biopython accepts and the recorded rules read the same way
(so not one-item lists, `order()` extraction or topology-dependent sites), the tree's evaluated parts (start, end,
strand, `<`/`>`, accession) and operator must equal Biopython's `parts` and `operator`, and the
joined feature sequence must equal `extract()`. Protein records go through the conformance
script's existing null-strand adapter (`docs/standards/conformance/README.md`), and a remote
extraction case supplies the referenced records Biopython needs. Written order, nesting, sites versus empty
intervals, and anything Biopython rejects use the INSDC text applied by hand
(`docs/standards/conformance/oracle.py`).

### GenomeTools 1.6.7 (`gt gff3validator`)

v1.6.7 is the latest release on [GitHub](https://github.com/genometools/genometools/releases).
Read from
[`src/tools/gt_gff3validator.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/tools/gt_gff3validator.c),
[`src/extended/gff3_parser.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/gff3_parser.c),
[`gff3_in_stream.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/gff3_in_stream.c)
and [`cds_check_visitor.c`](https://github.com/genometools/genometools/blob/v1.6.7/src/extended/cds_check_visitor.c):

- It checks syntax and nine columns, unique `ID`s, and that rows sharing an `ID` (a
  "multi-feature") share seqid, source, type, `Parent` and `Name`. A **different strand on such
  rows is only a warning** ("possible in rare cases").
- It refuses a feature outside its `##sequence-region` unless the region's landmark has
  `Is_circular=true`, and refuses any `Is_circular` value other than `true`.
- Its CDS check groups the CDS rows of one parent, and the rows of a multi-row CDS by their shared
  `ID`, walks each group from the first row, reversed when that row is on the minus strand, and
  requires each later phase to follow from the lengths before it. Rows sharing an `ID` must also
  share their `Target` name, and region bounds are checked only when that check is enabled and the
  region is declared.
  **It has no notion of evaluation order**, so its phase verdict is an oracle only for same-strand
  CDS rows in coordinate order. For trans-spliced, mixed-strand or origin-split CDS rows, and for
  phases the file gave that do not follow (two four-base rows with phases `0,0`, which import keeps
  today and gt refuses, `cds_check.c:64-109`), the corpus records gt's complaint as expected. A gt
  verdict never drives a phase change. gt also reads a CDS site row as a one-base feature
  (`gff3_parser.c:1659`) and expects the next phase to count that base, so for a CDS with a site,
  such as `join(1^2,<3..11)`, the corpus records gt's phase complaint as expected wherever a later
  row's emitted phase disagrees with gt's count, which includes the site's base; each fixture pins
  gt's verdict. Whether gt sorts the rows before this walk was not
  verified, so the corpus pins gt's expected output per fixture wherever row order matters.

**Use as oracle:** every GFF3 file Dunceious writes for the corpus passes `gt gff3validator`
(with the stated phase exception). gt says nothing about written order, private attributes or
the INSDC meaning of rows; those use the hand oracle and the read-back rule.

### Other oracles kept

- The 13 NCBI `table2asn` 1.29.324 terminal-stop cases pinned by #278.
- The NCBI annotwriter GFF3 fixtures (`src/core/formats/__tests__/fixtures/ncbi-gff3/`), compared
  with their GenBank translations.
- The conformance fixture cases J1–J5, W1, W2, O1, P1, S1, C1–C3.

### How the oracles run

As today: a script per tool under `docs/standards/conformance/` produces pinned outputs that are
committed and read by Vitest. CI runs no Python or gt. A pinned output records the tool version;
the new corpus outputs also record the command. Regenerating them needs Biopython 1.88 and GenomeTools 1.6.7 installed locally.

## Study: readers and writers today

### Fields and who writes them

Paths are relative to `src/`. "Writers" set the field; "readers" are the main consumers.

| Field | Writers | Main readers | Invariant each reader assumes |
|---|---|---|---|
| `start`/`end` (envelope) | `parseLocation` via `featureEnvelope` (`core/genbank/locationParser.ts:203`); GFF3 import min/max (`core/formats/gff3.ts:568-569`) or `featureEnvelope` (`:593`); `clipFeature` plain min/max (`domain/bio/intervals.ts:173`); `processTransposition` (`domain/bio/coordinate.ts:173`); editor via `featureEnvelope` (`app/logic/featureManager.ts:61`) | drawing, lane packing, length, focus, GFF3 export of segment-less features, attachment topology | `end < start` means an origin wrap; the envelope covers every local part |
| `strand` | parser majority vote, ties to +1 (`locationParser.ts:195`) or first interval, remote included (`:200`); GFF3 column 7, or for per-part features the majority unless a valid private `insdc_parent_strand` overrides it (`gff3.ts:584-590`); editor | `getFeatureStrand` (about 35 calls in 19 files), extraction for uniform features, GFF3 column 7 | uniform features: the strand of every part; mixed: none defined |
| `segments` | parser; GFF3 import and origin split (`gff3.ts:519-545`); `clipFeature`; `selectionGeometry`; `processTransposition`; editor | almost every reader | evaluation order when any part has its own strand, written order otherwise; strand on every part or none |
| segment `strand` | parser when nested or mixed (`locationParser.ts:180`, `:194`); `selectionGeometry` stores the copy `storedLocalParts` fills when only a remote part differs (`domain/bio/featureParts.ts:60-64`, `domain/bio/intervals.ts:242-244`) | extraction, translation, GFF3, drawing | present only for mixed or nested features, which `storedLocalParts` breaks |
| `partialStart`/`partialEnd` | parser; GFF3 import (`gff3.ts:441-447`); clipping (`intervals.ts:154-167`); attachment (`app/logic/bioResponse.ts:69`) | 5′/3′ partial (`domain/bio/locationFlags.ts:102`, `:112`), translation stop, GenBank and GFF3 export | the marker stays on the end it was written on through every reshaping |
| `gffStartRange`/`gffEndRange` | GFF3 import; origin unroll (`core/formats/gff3Rows.ts:41`); clipping (`intervals.ts:108`); attachment; editor strips stale ones (`featureManager.ts:65`) | GFF3 export (`gff3.ts:167`) | `boundary` equals the segment's boundary; `lostAtOriginSplit` keeps virtual coordinates |
| `locationString` | GenBank import (`core/genbank/featureParser.ts:104`); bond clipping rewrites it (`intervals.ts:268`); cleared by every edit, by every clip that changes the geometry (`intervals.ts:181-182`) and by attachment when a partial mark changes | GenBank export writes it unchecked (`core/genbank/serialize.ts:136`); display; `isOrderLocation` and `isUndrawnProteinBond` fall back to it; `isNestedComplementLocation` reads only it | re-parses to the structured fields, which no writer checks |
| `operator` | parser; GFF3 import infers `join` for more than one interval (`gff3.ts:582`); clipping keeps it | `isOrderLocation`, `isJoinedLocation`, `definesOneSequence` | — |
| `betweenBases` | parser; GFF3 `insdc_site` (`gff3.ts:432`); dropped by GFF3 import for more than one interval (`gff3.ts:580`) | `isBetweenBasesSite` | implies `start === end`, checked only by that helper |
| `writtenOrder` | parser; GFF3 `insdc_written_order`; `keptWrittenOrder`, `expandedWrittenOrder`; editor | `writtenOrderSegments` → envelope, connectors, frameshift junctions; GenBank nested rebuild | a permutation of the segment indices; kept aligned with `segments` through every reshaping |
| `remoteParts` | parser; GFF3 `insdc_remote`; `keptRemoteParts`, `expandedRemoteParts` | extraction refusal, length text, GenBank and GFF3 export | `index` counts local and remote intervals in stored order, a meaning three helpers compute differently |
| `biological` | `processTransposition` | display copies: tooltip, translation, codon marks | holds the source geometry; never persisted |
| `metadata._gffPhases`, `_gffPhaseState` | GFF3 import (`gff3.ts:544`, `:571`, `:610`) | GFF3 phase reuse (`gff3.ts:85-116`); GenBank `codon_start` (`serialize.ts:222`) | aligned with `segments`; deleted only by clipping and edits |
| `metadata._gffStrand` | GFF3 import of `.`/`?` (`gff3.ts:455`) | `getFeatureStrand` (`domain/bio/strand.ts:27`), GFF3 export | — |

### The same quantity derived in several places

- **Envelope:** `featureEnvelope` (LOC-6 rule), `clipFeature` (min/max), `processTransposition`
  (transposes the stored envelope), GFF3 import (min/max unless the row is extended or the order
  is authoritative).
- **Written order:** `writtenOrderSegments` (uses `writtenOrder`, else reverses on a text test),
  `keptWrittenOrder`, `expandedWrittenOrder`, the GenBank nested rebuild, and GFF3 export, which
  writes an identity order, reversed on the minus strand, when rows are non-monotonic
  (`gff3.ts:241-250`).
- **Per-part strand:** `evaluatedIntervals` and `formatInsdcLocation` include remote strands;
  `clipFeature`, `removedTranscriptionBases`, `extractLocatedSequence` and
  `resolvedTranslationFeature` use segment strands only.
- **Remote `index`:** inserted into the pre-split list (`formatInsdcLocation`), shifted past split
  pieces (`expandedRemoteParts`), or inserted into the stored list (`keptRemoteParts`,
  `evaluatedIntervals`).
- **First and last partial end:** computed three times (`locationFlags.ts`, `intervals.ts:155`,
  `insdcLocation.ts:56`).
- **Validity:** `validateLocation` (`core/genbank/locationValidation.ts:42`) runs
  regular-expression checks over the text, then calls `parseLocation` and range-checks its output
  (`:80-86`); import then parses the text a second time.

### Export deciding what a location means without import

| Where | Decision | Reads its own output back? |
|---|---|---|
| `serialize.ts:129-136` | writes `locationString` as stored, whatever the fields now say | no |
| `serialize.ts:131-134` | GenPept bond omission predicts how import would read the text (F7) | no |
| `serialize.ts:76-125` | rebuilds the nested written form | **yes**, and falls back to evaluation order without notice when the rebuild fails (`:144`, F3) |
| `serialize.ts:145-148` | one-part `order()` CDS omission, decided by a regular expression on the output | no |
| `insdcLocation.ts:53-73` | splits a wrapped segment into two descriptors under `operator ?? 'join'` | no |
| `gff3.ts:241-250` | invents `insdc_interval_strands` and an identity order (reversed on the minus strand) for non-monotonic rows | no |
| `gff3Rows.ts:63-89` | merges two pieces into one extended row when strand, written adjacency, no overlap, partials, remote placement and phase continuity line up | no; import re-splits at `gff3.ts:519-545` |
| `gff3.ts:217`, `:584-590` | writes `insdc_parent_strand` only when the majority differs; import uses it when the private order validates, else recomputes the majority | no |
| `gff3.ts:230-236` | writes a site at `feature.start`, ignoring segments | no |

### Found during the study

These are not in #316's tables. They are numbered N1–N6 so the IDs do not collide with conformance case S1 (`10^11`). Each becomes a corpus case; the redesign removes the cause.

| # | Finding | Location |
|---|---|---|
| N1 | Aligned display copies keep `writtenOrder` and `remoteParts` while `processTransposition` splits wraps and drops parts that start on a gap, so connectors fall back to the text heuristic in the aligned view. Display only. | [coordinate.ts:166-173](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/coordinate.ts#L166-L173) |
| N2 | The feature strand of a mixed-strand location is a majority vote with ties to +1, an invented rule. Biopython 1.88 leaves it undefined (`None`). | [locationParser.ts:195](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/genbank/locationParser.ts#L195), [gff3.ts:590](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L590) |
| N3 | `storedLocalParts` returns a copy with a strand on every local segment when only a remote part differs; `selectionGeometry` stores that copy and clipping keeps it, breaking the "strand only when mixed" invariant that other readers test. | [featureParts.ts:60-64](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/featureParts.ts#L60-L64), [intervals.ts:242-244](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/intervals.ts#L242-L244) |
| N4 | `_gffPhases` survives a wrap split in `selectionGeometry` and a segment-count change in `processTransposition`, so cached phases can stop lining up with the parts. Whether a reader then uses the stale phases was not traced. | [intervals.ts:241](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/domain/bio/intervals.ts#L241) |
| N5 | GFF3 export skips a feature whose split leaves no segment and is not a site, without a report. Reachability from valid input was not checked. | [gff3.ts:311](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L311) |
| N6 | GFF3 import never consumes `partial=true`, so it stays in metadata and is written again. Correct for an internal partial today; wrong once the editor can remove a marker. | [gff3.ts:395-470](https://github.com/JoaoVictorDaijo/dunceious/blob/33bf3aa72dc7ee087b2a674136dedd31bb0b9b0d/src/core/formats/gff3.ts#L395-L470) |

## The location contract

This is the contract every reader and writer obeys. Numbers are 0-based half-open, as in the rest
of the app; codecs convert at their boundary.

- **C1. One stored location.** A feature's location is one `LocationTree`. No other stored field
  describes where the feature is. Everything else is computed from the tree and the record frame
  (length, topology, alphabet).
- **C2. The tree is the written form.** Its leaf order is the order INSDC text writes the
  intervals (§3.4.3 examples). Printing it gives the INSDC text, with whitespace and line wraps
  removed.
- **C3. Evaluation order is derived.** `complement(X)` evaluates to the reverse of X's evaluation
  with every strand flipped; `join`/`order` evaluate their items in order (§3.4.2.2). This is the
  biological order every sequence, translation and 5′/3′ reader uses.
- **C4. `join` and `order` never mix** in one tree (§3.4.2.2). The tree holds its operator once,
  and every list node uses it.
- **C5. Boundaries carry their own uncertainty.** `<` belongs to a span's lower base, `>` to its
  upper base (§3.4.2.1), on either strand. An NCBI ambiguity range belongs to the boundary it
  describes, not to a GFF3 row.
- **C6. Local coordinates lie in the record.** A local leaf lies within `[0, length]`; only a
  remote leaf may lie beyond it (§3.4.2). Spans are non-empty and ascending; a contiguous origin
  crossing is a `join` of the high-side and low-side spans (LOC-6). An `order()` whose items cross
  the origin, such as `order(10..12,1..3)` on a 12-base circle, keeps its operator and today's
  wrapping envelope, since the envelope rule does not read the operator (`featureEnvelope.ts:74-100`).
- **C7. Sites are zero-length** boundaries: `n^n+1`, or `len^1` only on a circular record of
  length `len` (§3.4.2.1). A site is never a span end and never remote (LOC-5, as today).
- **C8. Remote leaves are never local bases.** A feature with a remote leaf defines no local
  sequence, translation or early-stop flag (LOC-8).
- **C9. `order()` defines no sequence** (LOC-2); a single local leaf, or a `join` with no remote
  leaf, defines one.
- **C10. Every tree is checked when built.** The reader, the GFF3 builder, the editor operations,
  selection clipping and the project loader all return trees through one checker. An unchecked
  tree never reaches a feature.
- **C11. Every writer's output reads back to the same tree** ([Read-back](#the-read-back-rule)).
  What a format cannot carry is named in the export report, never dropped silently.
- **C12. Same input, same tree.** Building a tree depends only on the input text, the record frame
  and, for GFF3, the documented FMT-11 precedence; never on iteration order, worker count or
  locale.

## Model

### Node types

```ts
// src/domain/bio/location/types.ts (new). Every field is readonly and every array and tuple
// readonly (`readonly [LocationNode, ...LocationNode[]]`); omitted here for brevity.

/** A record's frame: what a location is read and printed against. */
export interface LocationFrame {
  length: number;
  circular: boolean;
  alphabet: 'nucleotide' | 'protein';
}

/**
 * The finite value N of NCBI GFF3 `start_range=.,N` or `end_range=N,.`, kept when it differs from
 * column 4 or 5, exactly as GFF3 import keeps `gffStartRange`/`gffEndRange` today.
 */
export interface GffAmbiguity {
  /** N as written: 1-based, in the coordinates of the row that carried it. */
  limit: string;
  /**
   * The row was an extended origin-crossing row and the split piece cannot hold N, so N stays in
   * the extended row's coordinates (today's `lostAtOriginSplit`).
   */
  extendedRow?: true;
}

/** INSDC `<` on a lower boundary or `>` on an upper one (§3.4.2.1). A range needs its marker. */
export interface Beyond { ambiguity?: GffAmbiguity }

export interface Boundary {
  /** 0-based boundary position: a span's start (inclusive) or end (exclusive). */
  at: number;
  beyond?: Beyond;
}

/** `467`, `<467` or `>467`: one base, printed as a single number. */
export interface BaseLeaf { kind: 'base'; at: number; marker?: '<' | '>'; ambiguity?: GffAmbiguity }
/** `34..456` with its two boundaries. */
export interface SpanLeaf { kind: 'span'; lower: Boundary; upper: Boundary }
/** `n^n+1`, or `len^1` on a circular record: the boundary after base n. */
export interface SiteLeaf { kind: 'site'; after: number }
/** `J00194.1:100..202`: a base or span in another entry, in that entry's coordinates. */
export interface RemoteLeaf {
  kind: 'remote';
  accession: string;
  target:
    | { kind: 'base'; at: number; marker?: '<' | '>' }
    | { kind: 'span'; lower: { at: number; beyond?: true }; upper: { at: number; beyond?: true } };
}
export interface ComplementNode { kind: 'complement'; item: LocationNode }
/** A `join(...)` or `order(...)`; which one is `InsdcLocation.operator`. */
export interface ListNode { kind: 'list'; items: [LocationNode, ...LocationNode[]] }

export type LocationNode = BaseLeaf | SpanLeaf | SiteLeaf | RemoteLeaf | ComplementNode | ListNode;

export interface InsdcLocation {
  kind: 'insdc';
  root: LocationNode;
  /** Present exactly when the tree contains a list node (C4). */
  operator?: 'join' | 'order';
  /** GFF3 column 7 `.` or `?`, which INSDC cannot express; absent means stranded. */
  gffUnstranded?: '.' | '?';
  /**
   * GFF3 CDS phases, one per local part (sites included) in evaluation order, before any origin
   * seam merge. Today's `_gffPhases` has the same entries (one per split piece, `gff3.ts:538-544`)
   * in stored segment order, which runs opposite for a one-strand minus feature.
   */
  gffPhases?: ReadonlyArray<0 | 1 | 2>;
}
/** GenPept `bond(a)` or `bond(a,b)`, residues 0-based. */
export interface BondLocation { kind: 'bond'; residues: [number] | [number, number] }
/** Any other GenPept text containing `bond(`: kept unchanged, not drawn. */
export interface OpaqueLocation { kind: 'opaque'; text: string }

export type LocationTree = InsdcLocation | BondLocation | OpaqueLocation;

/** Only the checker returns this type (a type-level brand: no runtime field). */
export type CheckedLocation = LocationTree & { readonly __checked: unique symbol };
```

The tree is plain JSON data, so it crosses the worker boundary by structured clone and is stored
in project files as it is. Builders never write a key whose value is `undefined` or a `-0`; the
checker refuses both, so a structured clone and a JSON round trip of the same tree compare equal.

**Where the brand is required.** `BioFeature.location` is a `CheckedLocation`; every derived view
and editor operation takes one, and every operation returns one. The brand is type-only, so
structured clone does not carry it: the side that receives a tree from a worker message or a
project file runs the checker before treating it as checked.

**Leaf path.** A leaf is addressed by the list of steps from the root: an item index for each
`list`, `'item'` for each `complement`. A remote leaf's target is addressed through its leaf.
Checker problems and editor operations use these paths.

Rules the checker enforces (C10), from `(tree, frame)` alone:

| Node | Rules |
|---|---|
| all | positions are `Number.isSafeInteger` and not `-0`; every `kind` is known; no extra keys; no `undefined` values |
| `insdc` | `operator` present exactly when a `list` node exists; `gffPhases`, when present, has one entry per local part of `evaluatedParts`, sites included; `gffUnstranded` only when the tree has no `complement` node |
| `base` | `0 ≤ at < length`; `ambiguity` only with a `marker`, under the `span` rules; `marker` `<` prints `<n`, `>` prints `>n`, as the parser reads them today |
| `span` | `0 ≤ lower.at < upper.at ≤ length`; `1..1` and `1` stay distinct leaves; `ambiguity.limit` matches `^\d+$` with no direction rule, since import keeps any such limit that differs from the column today (`gff3.ts:438-444`); `extendedRow` only on a circular frame |
| `site` | `1 ≤ after < length`, or `after === length` only when circular (prints `len^1`); allowed as a list item (LOC-5); in either alphabet, since GenPept validation accepts an in-bounds site today (`locationValidation.ts:61`) |
| `remote` | accession matches `^[A-Za-z][A-Za-z0-9_]*\.\d+$` (§3.4.2.1(e), as today); target bounds `≥ 0` and ascending, with no upper limit (§3.4.2) |
| `complement` | any depth, as the parser reads today; `complement(complement(x))` is kept, since refusing it would change an import verdict |
| `list` | at least one item; a list may contain lists (`join(1..5,complement(join(10..20,30..40)))`, #241); a one-item list is kept so export writes back what was read |
| `bond`, `opaque` | protein frame only; the GenPept rules in locations.md are unchanged |

Three rules are contracts on the builders, not tree states, because the tree carries no
provenance:

- only the GFF3 builder, GFF3 attachment, the project loader and the format 2 migration create
  `ambiguity`, `gffUnstranded` and `gffPhases`; selection clipping may move or drop an existing
  `ambiguity` (as `projectGffRange` does today, `intervals.ts:109-117`);
- every operation that changes a local leaf's length, any strand, the evaluation order or
  `/codon_start` drops `gffPhases`, since each phase depends on every part before it (FMT-11). The
  editor does this today on any bounds, strand or `codon_start` change (`featureManager.ts:76-81`);
- every operation that changes a strand drops `gffUnstranded`, as the editor deletes `_gffStrand`
  on a strand change today (`FeatureEditorModal.tsx:186`).

The reader enforces the forms that are refusals rather than tree states, as #298 does today: `>` on
a lower or `<` on an upper boundary, a site as a span end, a remote site, one-of and `(a.b)`
positions.

### Where markers and ranges live

- **Partial markers** live on the boundary they were written on: `span.lower.beyond` is `<`,
  `span.upper.beyond` is `>`. This keeps today's per-end storage (decision 10 of the
  [2026-11-06 spec](2026-11-06-locations-operator-sites-remote.md#decisions-on-the-second-draft))
  and removes `partialStart`/`partialEnd` as separate fields. 5′/3′ partiality is derived (below).
- **NCBI ambiguity ranges** live inside the marker of the boundary they describe. GFF3 import reads
  only `start_range=.,N` and `end_range=N,.` today, the form NCBI says its files always use, and
  keeps the limit only when it differs from the column; the tree keeps the same limit, as written.
  Any other value stays in metadata and is written back, as today. `ambiguity` replaces
  `gffStartRange`/`gffEndRange`. When an extended row splits at the origin and the piece cannot
  hold the limit, `extendedRow` keeps it in the row's coordinates, so GFF3 export restores it on
  the extended row as `unrollGffRow` does today (`gff3Rows.ts:41-57`), and INSDC export names it.
- A GFF3 range comes with the INSDC marker on that boundary, as GFF3 import sets `partialStart` or
  `partialEnd` with every range today (`gff3.ts:438-444`). Printing INSDC writes `<`/`>` and
  drops the range, naming the feature and range in the export report. INSDC 11.4 forbids form (c)
  for new entries, so no `(a.b)` form is written. This closes R6-4 and F1 as the standard settles
  them.

### INSDC forms and their trees

| INSDC text | Tree |
|---|---|
| `467` | `base(466)` |
| `<345..500` | `span(<344, 500)` |
| `123^124` | `site(after 123)` |
| `120^1` (circular, length 120) | `site(after 120)` |
| `join(12..78,134..202)` | `list[span, span]`, operator `join` |
| `complement(join(2691..4571,4918..5163))` | `complement(list[span, span])`, `join` |
| `join(complement(4918..5163),complement(2691..4571))` | `list[complement(span), complement(span)]`, `join` |
| `complement(join(complement(1..2),5..6))` (J4) | `complement(list[complement(span), span])`, `join` |
| `join(1..100,J00194.1:100..202)` | `list[span, remote(J00194.1, span)]`, `join` |
| `order(1..3,11..13)` | `list[span, span]`, `order` |
| `join(115..120,1..5)` (circular) | `list[span(114,120), span(0,5)]`, `join` |
| `join(5^6,10..20)` | `list[site(after 5), span]`, `join` |
| `bond(12,30)` (protein) | `bond(11, 29)` |
| `bond(1 2,6)` (protein) | `opaque("bond(1 2,6)")` |

### Derived views

Each is a pure function of `(tree, frame)`, in `src/domain/bio/location/`, except two that need one
more input: `gff3Rows(tree, frame, { type, codonStart, legacyPhase })`, since only a CDS has
phases, its frame comes from `/codon_start`, and today's exporter starts from `metadata.phase`
when neither a phase state nor `codon_start` exists (`gff3.ts:104`), and `displayParts`, which takes the alignment's column lookup.
"Replaces" names the field or function it retires. Each keeps today's result for every GenBank-imported feature; the
corpus pins that equality.

| View | Definition | Replaces | Oracle |
|---|---|---|---|
| `evaluatedParts` | leaves in evaluation order (C3), each with strand, 0-based bounds, markers, accession and leaf path; sites included as zero-length parts | `segments` (local), `remoteParts`, `storedLocalParts`, `evaluatedIntervals` | Biopython `parts`; hand oracle for J4, J5, W2 |
| `writtenLeaves` | in-order leaves | `writtenOrder`, `writtenOrderSegments`, `keptWrittenOrder`, `expandedWrittenOrder` | INSDC text by hand |
| `operatorOf` | `tree.operator` | `operator`, `isOrderLocation` | Biopython `operator` (multi-part only) |
| `featureStrand` | `1` or `-1` when every leaf, local and remote, reads on that strand; `'mixed'` otherwise; undefined for a bond, an opaque bond and an unstranded GFF3 tree | `strand`, `getFeatureStrand` for locations | Biopython `strand` (`None` = mixed) |
| `envelope` | `featureEnvelope`'s rule (`featureEnvelope.ts:74-100`) applied to the local leaves in written order, as the GenBank parser calls it today with a stored envelope of `[0,0)` (`locationParser.ts:203`), so the stored-wrap input at `:91` goes away ([Result changes](#result-changes)): linear min/max; on a circular record the LOC-6 written-order wrap test, with its overlap fallback; `[0,0)` for a remote-only feature; the first residue for a bond and `[0,0)` for an opaque bond | `start`/`end`, `featureEnvelope`, every min/max copy | LOC-6 hand cases, W1, W2, phiX174 |
| `isSite`, `definesOneSequence`, `isJoined` | from the root and leaves (C7–C9) | `betweenBases`, `isBetweenBasesSite`, `locationFlags.ts` helpers | LOC-2, LOC-5, LOC-8 cases |
| `fivePrimePartial`, `threePrimePartial` | the marker at the 5′ or 3′ end of the first or last *residue-bearing* part in evaluation order, remote parts included and sites skipped, as `evaluatedIntervals` reads today (`locationFlags.ts:86-96`), with one correction listed in [Result changes](#result-changes) | `isFivePrimePartialLocation`, `isThreePrimePartialLocation` | 13 `table2asn` cases |
| `printInsdc` | the INSDC text, or `no-insdc-form` with a reason | `locationString`, `formatInsdcLocation`, the GenBank nested rebuild | read-back rule; Biopython round trip |
| `gff3Rows` | one row per evaluated local part, merged at the origin seam (below); for a CDS, each part's phase comes from `gffPhases` when present, otherwise FMT-11 from `/codon_start`, else from `legacyPhase`, else 0; a merged row writes its first part's phase. The caller passes `legacyPhase` (today's `metadata.phase`) only when today's exporter would use it: no `codon_start` and no `_gffPhaseState` or `_gffPhaseKeyed` (`gff3.ts:92`, `:104`). From step 6, when GFF3 export moves to `gff3Rows`, loading replaces `_gffPhaseState` with the flag `_gffPhaseKeyed=true`, which holds no geometry, for this test (C1); until then the old exporter reads `_gffPhaseState` as today, and clipping and edits clear `metadata.phase` as today (`intervals.ts:189-195`, `featureManager.ts:76-81`) | `gffExportParts`, `unrollGffRow`, `collapseOriginSeam` | gt 1.6.7; read-back rule; NCBI fixtures |
| `displayParts` | `evaluatedParts` mapped through an alignment's column lookup, markers kept | `biological` and transposed `segments` | #307 case; unaligned view equality |

`featureStrand` returning `'mixed'` removes N2's majority vote. Readers that need one direction
for a mixed feature (an arrowhead, a GFF3 column) use each part's strand.

## The read-back rule

**Every writer's output reads back through the one reader to the same tree.** Each format is
compared on the parts it carries:

- **Geometry** is the tree without `gffUnstranded`, `gffPhases` and `ambiguity`. Every
  writer must give back the same geometry.
- **Provenance** is compared only where the format carries it. GFF3 carries all three; INSDC text
  carries none; the project file carries everything.

Per format:

- **INSDC text** (GenBank, GenPept, display): `readInsdc(printInsdc(t), frame)` has the same
  geometry as `t`. GenBank export checks this per feature at run time. A feature that fails is
  omitted and named in the export report; nothing is written that reads back differently. Each
  dropped `ambiguity` is named in the report. The check runs on the feature lines as the writer
  emits them (one line for GenBank today, `serialize.ts:204`), so a wrapped GenPept endpoint
  reads back the way import would read it (F7, below).
- **GFF3:** the GFF3 builder, run on a feature's rows and their `insdc_location` attribute, gives
  the same geometry, the same `gffUnstranded`, the same `ambiguity` values, and the phases the rows
  carry. A tree with no `gffPhases` reads back with the phases export computed (FMT-11), which is
  not a mismatch: phases are compared only when the source tree held them. A limit export cannot
  carry (FMT-11's named range loss, `gff3.ts:175-180`) is named in the report and left out of the
  comparison. GFF3 export checks this per feature at run time with the same omit-and-name rule.
  Source features are outside this rule: export folds them into the record-wide region row and
  import reads that row as record details (`gff3.ts:298`, `:318-330`, `:500`), as today. Each
  source feature whose tree differs from the one fresh attachment rebuilds from that row (a
  forward span over the whole record, `gff3.ts:334`, `domain/bio/details.ts:39`), whether in
  strand, extent, list or markers, and each source boundary range the row does not write (the row keeps one range per
  end, `gff3.ts:318-330`), is named in the export report. Corpus cases export two source spans,
  and two full-length sources with different ranges, through attachment.
- **Project file:** loading what was saved gives the same trees; checked by tests over the corpus,
  since the project writes the tree itself.

The corpus checks the rule for every case and every writer. The runtime checks cost one parse per
exported feature.

## Codecs

### The reader

`readInsdc(text, frame, evidence?): CheckedLocation | LocationRefusal` is a recursive-descent
parser over the §3.4 grammar. It replaces `parseLocation`, `evaluate`, `parseCoord`, the
regular-expression checks of `validateLocation` and the guards (`guardSiteSpanEnd`,
`guardOneOfPosition`, `guardRemoteSite`). Every refusal keeps today's code and message
(`malformed-location`, `unsupported-location`, `location-out-of-range`, `missing-location`), so
#298's validation contract and its tests stand unchanged. Line joining before the reader stays as
it is (F5 and F6 are owner-settled).

`evidence` carries what the joined text alone cannot show. Today a GenPept bond endpoint stays
opaque when a line wrap splits its digits with whitespace beyond the standard continuation
indentation (locations.md, GenBank import enforcement), and the same joined text could otherwise
read as a strict local bond. The feature parser passes `{ opaqueBond: true }` in that case, as it
decides today from the original lines, and the reader returns `opaque` for it.

### GenBank and GenPept

- Import: `readInsdc` on the joined location text, with the wrap evidence above. No other location
  field is set.
- Export: `printInsdc` plus the read-back check, run on the lines as the writer emits them. An
  opaque bond whose wrapped text would reimport as a strict local form is omitted and named, the
  rule locations.md records today (F7's case, now decided by the reader).
- The one-part `order()` decision of 2026-11-18 keeps its two recorded conditions:
  - Every selection export omits a CDS clipped down to one part of an `order()` location.
  - GenBank export omits a one-part ordered CDS "when formatting would drop the operator".
    `printInsdc` keeps a one-item `order(x)`, so formatting no longer drops it and that export
    omission stops firing ([Result changes](#result-changes)).
- A written order that no INSDC nesting can express cannot exist: the tree is the written order.
  F3's silent fallback goes away.

### GFF3 import: building the tree

Row grouping and evaluation order follow FMT-11's precedence unchanged. The builder turns the
evaluated rows into a tree in the canonical form Biopython 1.88's writer uses:

1. One row: a leaf (`site` for a zero-length row with `insdc_site=true`, otherwise a `span`, also
   for a one-base row, since GFF3 coordinates cannot tell `5` from `5..5`; the `insdc_location`
   match restores a base), inside `complement()` when the row is on the minus
   strand.
2. All rows on the minus strand: `complement(list[rows reversed])`.
3. Otherwise: `list[rows]`, each minus row inside its own `complement()`.

The operator is `order` with `insdc_operator=order`, otherwise `join` when there is more than one
row. An extended row becomes two spans at the origin, each with the phase import computes for it
today (`gff3.ts:538-544`). `start_range`/`end_range` become `beyond` on the boundary that column 4
or 5 names, with `ambiguity` when the limit differs from the column. CDS phases become `gffPhases`
in the evaluation order of their rows (FMT-11), not in today's stored segment order, which today's
readers reverse for a one-strand minus feature (`gff3.ts:606-607`, `serialize.ts:227-228`).

From step 6, the GFF3 worker returns frame-free candidates (row groups in file order with their
attributes) and trees are built only at attachment, against the matched record's frame;
FMT-11's fallback ordering, and the legacy rank checks that need the frame, run there, after the
`insdc_location` check. Until
then the worker keeps returning today's `parseGFF3` features (`workers/handlers/bio.ts:80`).

**Matching rows to leaves.** The builder matches file rows to leaves before it compares
anything, in the file's row order, before FMT-11's fallback sorting; coincident leaves match rows in file order. The fallback sort
keeps its own tie-breaker (`gff3ImportOrder.ts:128-134`). With
a usable `insdc_location`, it lists the attribute tree's local leaves in the order `gff3Rows`
writes rows, computed without the seam merge or any phase, and matches them to the rows by
coordinates and strand, consuming two leaves only for an actual extended row: a row matches one leaf,
or an extended row matches the two leaves that meet at the origin; a zero-length row matches a
site, so a site beside a one-base span stays a site. Ranges and phases then go to the leaves that
own them, and only then is the merged `gff3Rows` projection compared with the file. So
`join(115..120,1..5)` with phases `0,1` stays two rows, and a linear `join(10..12,1..3)` written
as two descending rows is not undone by the ascending fallback sort (`gff3ImportOrder.ts:128-134`).
`gffUnstranded` comes from the group's first row after import ordering (`part` ranks included), as today: a merged group keeps only the first
row's `_gffStrand` (`gff3.ts:455`, `:555-571`), so `.` then `+` is unstranded and `+` then `.` is
not. A group whose first row is `.` or `?` and that also has `-` rows, which today's import
accepts and stores as `_gffStrand` beside a minus part (`gff3ImportOrder.ts:103-120`,
`gff3.ts:546-571`), reads its rows' strands and drops the unstranded flag, with a notice naming
the feature. Without the attribute,
an extended row becomes a list of its two pieces even when it is the feature's only row, `join`
unless `insdc_operator=order` says `order` (`gff3.ts:581`), and a
legacy one-row `insdc_operator=order` keeps `order`. A CDS takes `/codon_start` from the phase of
its first row in evaluation order (FMT-11), a legacy `insdc_site=true` row included, overriding a `codon_start` attribute, as
today (`gff3.ts:605-608`). A site row keeps its phase in `gffPhases`, as today's cache does.
Coincident rows, such as the `5 5` rows of `join(5^6,5..5)`, match in file order to the leaves in
that same order, and each takes its kind
from its matched leaf. A legacy site row with a range or partial marker (`start_range`, `end_range` or
`insdc_partial_*`, today stored on the zero-length segment) keeps neither, since a site has no
boundary to hold them; `fromLegacyFields` from step 3, and the builder from step 6, name what
they dropped in a notice. Corpus cases pin that pair, a site beside a one-base span, a
minus-strand extended row, a one-row legacy `order`, the two seam cases above, a CDS with phase
`0` and `codon_start=2`, and a CDS whose
first row is a site with phase `1`.

**One private attribute replaces six.** Export writes `insdc_location=<printInsdc text>` on
every row of a feature, percent-encoded with GFF3 1.26's column 9 rules (`,` `;` `=` `&` `%`,
tab, newline, carriage return and other control characters). Import reads it with `readInsdc`
when every row of the feature carries the same value, maps the rows' phases onto that tree's
parts by the matching above, then checks that `gff3Rows` of the result gives the file's rows. If both hold, the tree is the attribute's geometry with the rows'
provenance. If not, import ignores the attribute with a notice naming the feature, as FMT-11 rule 1
does today for invalid private attributes, and builds from the rows.

The six attributes export writes today (`insdc_operator`, `insdc_site`, `insdc_remote`,
`insdc_written_order`, `insdc_interval_strands`, `insdc_parent_strand`, `gff3.ts:212-232`) and
the legacy `insdc_partial_start`/`insdc_partial_end` that import already reads stay readable for
files older Dunceious versions wrote; none is written any more. When they validate
as today, their rows go through `fromLegacyFields`, the project migration's builder, so the
written order and remote placement they carry reach the tree. A written order no INSDC nesting
can express falls back to evaluation order with a notice naming the feature and its old and new
envelope. Like the attributes it replaces, `insdc_location` is Dunceious's own, filling a GFF3
1.26 gap.

### GFF3 export

`gff3Rows` gives the rows. Two consecutive evaluated parts merge into one extended row under
today's `collapseOriginSeam` conditions (`gff3Rows.ts:63-89`, called at `:101`), restated on the
tree. Only the first pair that meets all of them merges:

- a circular record whose `envelope` wraps (start after end);
- same strand, and the high piece directly before the low piece in written order;
- the high piece ends at `length`, the low piece starts at 0, both are non-empty, and they are
  strictly apart (the high piece starts after the low piece ends);
- no `>` on the high piece's upper boundary, no `<` on the low piece's lower boundary, and no
  remote leaf between them;
- for a CDS, the second part's stored or computed phase follows from the first part's phase and
  length; a non-CDS has no phase test.

GFF3 1.26 defines how to write a crossing row; these conditions decide when two parts are one
crossing, so `join(80..120,1..90)` and `join(61..120,1..60)` on a 120-base circle stay two rows. FMT-11's range rules,
phase continuity, `partial=true` and the `Is_circular` region row are unchanged.

### GFF3 attachment

Attachment builds trees from the frame-free candidates with the same builder against the matched
record's frame. #332 and R6-1 are about which frame applies. PR #348 fixes #332 on the current
model: the file's circular declaration when present (a row from base 1 with `Is_circular=true`,
which must agree with `##sequence-region` and with the matched record), otherwise the loaded
record's topology (FMT-9). The builder takes that frame. Rows past the end of a linear record are
#353's fix, also on the current model. Source-region bounds set `beyond` (and `ambiguity`) on the
source leaf's matching boundary,
as `bioResponse.ts:69` does today.

## Selection, transposition and translation

- **Selection clipping** is `clipTree(tree, range, frame) → { tree, losses }`. It clips each
  local leaf, drops leaves outside the range and rebases the kept leaves and sites into the
  fragment's coordinates. Both of today's marker rules stay: every boundary the selection cut
  gains its marker (`intervals.ts:108-117`), and the first and last kept residue-bearing parts in
  evaluation order also gain one when an earlier or later visit was dropped
  (`intervals.ts:154-167`; LOC-4 and decision 13). The result is checked against the fragment's
  frame. A kept base that needs both markers becomes a one-residue span, which today's
  serializer writes as `<n..>n` (`insdcLocation.ts:69`). It keeps a site only when both
  neighbouring bases are selected and moves each `ambiguity` as FMT-11 says; a range the fragment
  cannot hold (an `extendedRow` limit on a linear fragment) keeps its marker and goes into the
  losses, so the export notice still names it. It keeps `gffPhases` when no part is cut or dropped,
  a pure rebase included, as today's legacy cache survives a rebase (`gff3.ts:92-93`,
  `intervals.ts:189`), and drops them otherwise; corpus cases cover a legacy and a keyed cache. The
  feature-level caller keeps today's `/codon_start` adjustment for a CDS cut at its 5′ end
  (`intervals.ts:197-201`), so the clipped protein keeps its frame; a corpus case pins it. A list
  left with one item stays a list; a tree left with no local leaf follows today's loss rules. The
  result goes through the checker. Losses (dropped sites, bonds, one-part `order()` CDS) feed the
  existing named notices. Finding 29 (a fragment of a circular record exported as circular) is
  about the record frame, not the tree; it stays its own fix.
- **Alignment transposition** keeps the tree untouched and computes `displayParts` for the aligned
  view. Markers, written order and remote positions cannot be lost because nothing is copied.
  This removes #307's cause and N1.
- **Translation and feature sequence** read `evaluatedParts`, `definesOneSequence` and the 5′/3′
  views. TRANS-1 to TRANS-4 are unchanged.

## Editor operations

The feature-editor package ([#231](https://github.com/JoaoVictorDaijo/dunceious/issues/231),
[#246](https://github.com/JoaoVictorDaijo/dunceious/issues/246), and the `join`/`order` choice and
partial toggles left from PR #306) edits a tree through these operations. Each takes leaf paths and
returns a checked tree, or the checker's problems with leaf paths, so Save can name the bad
interval (#246). The builder contracts above say which operations drop `gffPhases` and
`gffUnstranded`; `moveLeaf` drops `gffPhases` because it changes evaluation order. Bond and opaque
locations take no operation, as today. Remote leaves are read-only, as in the UI today: an
operation that would change one returns the problem `remote-read-only` with its leaf path. An
operation on a leaf kind it does not cover returns `wrong-leaf-kind`.

| Operation | Effect |
|---|---|
| `setBoundary(leaf, side, at)` | moves one boundary of a span; moves a base or a site (`side` ignored; a site moves `after`); keeps the marker (decision 12); drops `ambiguity` on the moved boundary only, as the editor keeps an unchanged boundary's range today (`featureManager.ts:65-72`) |
| `setBeyond(leaf, side, on)` | the partial-end toggle. On a span, `<` on `lower` or `>` on `upper`; turning it off drops that boundary's `ambiguity`. On a base, sets `marker` to `<` or `>`, or clears it; a base holds one marker, so setting one replaces the other, and replacing or clearing it drops the base's `ambiguity`. A site has no marker (`wrong-leaf-kind`) |
| `addLeaf(listPath, index, span, strand)` | inserts a span at `index` among the items of the list at `listPath`, inside an extra `complement()` when the complements above that list would otherwise give it the wrong strand. The operator is kept. When the tree has no list, the root becomes `list[root, new]` and the operator becomes `join` |
| `removeLeaf(leaf)` | removes the list item that contains the leaf (the leaf with any `complement()` around it); a nested list left empty is removed the same way, up to the outermost ancestor left empty. A list left with one item stays a list. Refused for the last leaf of any kind, for the last local leaf unless remote leaves remain (as `refuseLocationEdit` does today), and for a leaf with no list ancestor (`not-in-list`) |
| `moveLeaf(leaf, index)` | moves the list item that contains the leaf within its list (written order, and so the LOC-6 envelope); `not-in-list` for a leaf with no list ancestor |
| `setOperator('join' \| 'order')` | sets `tree.operator`; refused when the tree has no list |
| `toggleLeafStrand(leaf)` | removes the `complement()` directly around the leaf, or adds one: only that leaf's strand flips, its written and evaluation positions stay |
| `toggleFeatureStrand()` | removes the root `complement()`, or adds one: the reverse complement of the whole feature |
| `siteToSpan(site, lower, upper)` / `spanToSite(leaf, after)` | replaces the leaf; a site given width becomes a span (as today); a span or a base becomes a site only at a valid boundary |
| `setText(text)` | optional raw INSDC entry through `readInsdc`; the CLC Genomics Workbench, Artemis 18.0.0 and UGENE manuals document such a field (editor survey, 2026-10-23) |

The UI shows 1-based inclusive positions and converts at its boundary (#231). Remote leaves stay
read-only in the UI, as today. Which of these the UI exposes is the editor package's decision.

## Project file: format 3 and migration

**Owner decision 2026-12-08** (FMT-14 left migration policy open): format 3 stores the tree, a
format 2 project migrates when it is opened, a conflict refuses the file and names the feature,
and an envelope that the tree computes differently for a feature saved without location text is
recomputed and named in the load log rather than refused.

**Format 3** stores each feature's `location` as the tree's JSON. Save writes `format: 3`. Load
accepts 2 and 3, and refuses a higher number with "saved by a newer version of Dunceious"
(today's check says "earlier" for any format other than 2).

**Loading format 2, features with text.** A feature "with text" has a `locationString`. Today's
format 2 loader runs first, unchanged (`readProjectLocation`, `app/logic/projectFile.ts:132-181`): it
validates the text, fills missing fields from it, compares the present ones in today's stored
layout (written order for a one-strand feature, evaluation order otherwise, remote parts by
`index`), applies the legacy remote-prefix recovery, and refuses a conflict, strand included. The
tree is then `readInsdc(text, frame, { opaqueBond })`, where `opaqueBond` is today's verdict from
the saved empty geometry (`isUndrawnProteinBond`). Its NCBI ranges follow the
`gffStartRange`/`gffEndRange` row below, and its metadata the last table.

**Loading format 2, features without text.** `fromLegacyFields` builds the tree from the stored
fields:

| Format 2 field | Rule |
|---|---|
| `segments` (bounds, per-part `strand`) | built into leaves: uniform strand means written order, inside `complement()` when `strand` is −1; per-part strands mean evaluation order, rebuilt into the written form from `writtenOrder` with today's `nestedLocation` logic moved into the domain. A zero-length part becomes a site; a part with `start > end` on a circular record becomes two spans split as `splitFeaturePart` does today, markers on the outer pieces |
| absent `segments` | one leaf from the envelope on the feature's `strand` (inside `complement()` when −1), split the same way when `start > end` |
| `partialStart`/`partialEnd` | become `beyond` on the boundary they name; on a site, dropped and named in the load log (a site has no boundary); a corpus case pins a marker-only site |
| `gffStartRange`/`gffEndRange` | become `ambiguity` on the boundary named by `boundary`, `limit` as written, `extendedRow` from `lostAtOriginSplit` (with text, too); on a site, the range and its marker are dropped and the load log names them |
| `operator` | becomes `tree.operator`; inferred `join` for more than one interval, as GFF3 import does |
| `betweenBases` | the single zero-length part becomes a site |
| `writtenOrder` | as above; a permutation no INSDC nesting can express falls back to evaluation order and the load log names the feature and its old and new envelope |
| `remoteParts` | inserted at `index` among the stored intervals |
| `start`/`end` | recomputed by `envelope`; a difference is named in the load log (owner decision above) |
| `strand` | gives the strand of the parts when no part carries one (the loader refuses a mix, `app/logic/projectFile.ts:214`) and of the envelope leaf; format 2 requires it to be 1 or −1 (`:90`) |

**Every format 2 feature:**

| Format 2 field | Rule |
|---|---|
| `metadata._gffPhases`, `_gffPhaseState` | become `gffPhases` only when GFF3 export would reuse them today: the state matches the geometry, or neither `_gffPhaseState` nor `codon_start` exists (`gff3.ts:89-116`). They are re-indexed from stored segment order to evaluation order, reversed for a one-strand minus feature as the readers at `gff3.ts:606-607` and `serialize.ts:227-228` read them; a corpus case pins a minus-strand two-exon CDS with distinct phases through both format 2 load and GFF3 import. A stale cache is dropped, and `/codon_start` is never written from it. `_gffPhaseState`, stale or not, stays in metadata until step 6 turns it into `_gffPhaseKeyed=true`; the step 4 differential cases include a stale and a reusable keyed cache |
| `metadata._gffStrand` | becomes `gffUnstranded`; on a feature that also has a minus part (reachable from today's GFF3 import of a mixed `.`/`-` group), it is dropped and the load log names the feature, as the GFF3 builder does |
| `biological` | never persisted; deleted on load as today |
| everything else (`type`, `name`, `color`, `hubEdit`, `translationExceptions`, `unknownQualifiers`, other `metadata`) | copied unchanged |

GenBank export keeps its `/codon_start` fallback for a CDS without one (`serialize.ts:220-234`),
reading `gffPhases` instead of `_gffPhases`, so only a stale cache stops feeding it
([Result changes](#result-changes)).

The resulting tree goes through the checker; a refusal refuses the project and names the feature.
Load never rewrites the user's file; the original stays on disk until the user saves. A format 3
file cannot be opened by an older Dunceious, which refuses it with its existing message.

## Rewrite order

Each step is one PR into `develop`, with `[CF-Pages-Skip]` in its title, green on the full suite.

**Behaviour is preserved by test, not by restatement.** Steps 3–8 keep today's results except
the rows of [Result changes](#result-changes). Each of their PRs runs a differential test, as the
characterization tests of a refactor do: the corpus inputs and the seeded enumerator's features go
through the old path and the new one, and any difference not listed in Result changes fails it.
Where this spec restates today's behaviour and the code disagrees, the code governs; the PR names
the difference, and a difference that changes a result goes to the owner before it lands.
Steps 3–8 run expand and contract. From step 3 every feature has a tree, and the old fields are a
cache that `withDerivedGeometry` rewrites from the tree. A producer not yet moved still writes the
old fields as its input to `fromLegacyFields`, but what it wrote is replaced by the cache, so
memory and a saved project never disagree. Each step moves some producers to the tree, and the
guard test's list of modules still allowed to write an old field shrinks with it until step 9
empties it.

1. **Regression corpus** ([below](#regression-corpus)). Cases, hand-derived expectations and the
   oracle scripts, run against the current code. A case that fails today is marked with its
   finding and `it.fails`, so its fix flips it. No production change.
2. **Location core.** `src/domain/bio/location/`: types, checker, `readInsdc`, `printInsdc`,
   derived views, `fromEvaluated` (the canonical builder) and `fromLegacyFields`. Domain only, no
   callers. Tests: the corpus's location cases, Biopython parts, and printing and reading every
   corpus tree plus trees from a small seeded enumerator in the test (no new dependency).
3. **Tree on every feature.** `BioFeature.location` added. GenBank import sets it with
   `readInsdc`, and `withDerivedGeometry` writes the old fields from it. Every producer not yet
   moved (GFF3 attachment, selection clipping, the editor, source synthesis in
   `domain/bio/details.ts` and in the GenBank writer (`serialize.ts:190`), features created from
   search hits, the project loader) keeps writing the old fields, then sets the tree with
   `fromLegacyFields` and takes the cache back from it; `fromLegacyFields` drops a `_gffStrand`
   that sits beside a minus part, and a range or marker stored on a site, each with its notice. The GFF3 worker still returns today's
   features; attachment applies `fromLegacyFields` against the matched record's frame. Cached
   phases are checked against the old geometry with today's reuse rule (`gff3.ts:89-116`) before
   the cache is rewritten, and kept phases are re-keyed to the new `_gffPhaseState` (step 6 replaces the key with `_gffPhaseKeyed`), so a changed
   envelope does not discard them. Aligned display copies keep the source tree and their display fields. The guard
   test lists exactly these modules. In the cache, `strand` keeps today's parser rule for a mixed
   feature (majority, ties to +1, `locationParser.ts:195`). The envelope and strand changes listed
   for step 3 in [Result changes](#result-changes) start here; nothing else changes.
4. **Project format 3** and the format 2 migration. Every feature has a tree by step 3.
5. **GenBank and GenPept export** through `printInsdc` and the read-back check (F3, F7, the
   one-part `order()` change).
6. **GFF3** import builder, `insdc_location`, export through `gff3Rows` with the read-back check,
   and attachment. gt 1.6.7 joins the corpus outputs. Findings 28, 31, R6-2, R6-3, N5 and N6 are
   checked here.
7. **Selection and alignment.** `clipTree` and `displayParts` (#307 class, N1, N3, N4).
8. **Readers and editor.** Viewer, details, length text, search staleness, translation and the
   editor's geometry move to the derived views and editor operations; `featureStrand` reports
   `'mixed'`. The editor package can then build on the operations.
9. **Contract.** Delete the old fields and `withDerivedGeometry`; add a lint rule that forbids
   them; update the living documents.

Steps 5 and 6 need step 4, and step 7 needs step 3; none needs another of the three, so they can
run in parallel. Step 8 needs 5–7; step 9 needs 8.

## Regression corpus

Each case is one JSON file under `src/domain/bio/location/__tests__/corpus/`:

```jsonc
{
  "id": "I332-undeclared-circular-landmark",
  "source": "#332",
  "frame": { "length": 12, "circular": true, "alphabet": "nucleotide" },
  "input": { "format": "gff3", "text": "…" },        // or genbank, insdc, project
  "steps": ["import", "export:gff3", "import"],      // also select:a-b, align:…, edit:…
  "expect": {
    "location": "join(10..12,1..3)",                 // printInsdc of the tree
    "evaluated": [[9, 12, 1], [0, 3, 1]],
    "envelope": [9, 3],
    "sequence": "ATGAAA", "protein": "MK",
    "notices": ["…"]
  },
  "oracle": "hand"                                    // or biopython-1.88, gt-1.6.7, table2asn-1.29.324, ncbi-fixture
}
```

Expected values are derived by hand from the standards, never from Dunceious's output. Pinned tool
outputs live beside the scripts under `docs/standards/conformance/location-corpus/`. Sources:

- conformance cases J1–J5, W1, W2, O1, P1, S1 and C1–C3;
- every finding in #316: 26–31, R6-1 to R6-4, F1–F3, F5–F7, and N1–N6 above;
- the tests added by PR #331 (row order and origin) and the fixes for #332 (undeclared circular
  landmark) and #307 (transposition partials) when they merge;
- the 13 `table2asn` terminal-stop cases and the NCBI GFF3 fixtures (phiX174 `NC_001422.1`, Arabidopsis chloroplast `NC_000932.1` with rps12);
- the GenBank examples already under test (SCU49845, VMO1, the SARS-CoV-2 orf1ab polyprotein
  with its 31 `order()` sites);
- the #313 review probes (about 40 scripts), each turned into a case with a hand-derived
  expectation. **Where they are is an open question** ([below](#open-questions)).

## Result changes

Results this design changes on purpose. Each is a corpus case and is listed in its PR.

| Change | Why | Step |
|---|---|---|
| Mixed-strand features report strand "mixed", not the majority | N2; Biopython leaves it undefined; the majority vote is invented | 8 |
| A GFF3 feature on a circular landmark with no extended row and no private attribute gets the LOC-6 envelope of its canonical tree, not min/max | C1: one envelope function. For a plus-strand CDS given as two in-bounds rows ranked by `part` across the origin, min/max covers nearly the whole circle; LOC-6 gives the crossing span | 3 |
| A stored wrapping envelope whose parts leave a gap at the origin (GFF3 import, the editor) no longer declares a wrap; the envelope follows the written order, as for GenBank import | the tree has no stored envelope (`featureEnvelope.ts:91`) | 3 |
| A GFF3 feature whose valid `insdc_parent_strand` differs from the parser's majority rule takes the rule's value until step 8 reports `'mixed'` | the cache follows the tree | 3 |
| A format 2 feature saved without location text gets the recomputed envelope, named in the load log | owner decision 2026-12-08 | 4 |
| A GFF3 file from an older Dunceious whose `insdc_written_order` no INSDC nesting can express imports in evaluation order, with a notice naming the envelope change; so does such a format 2 feature | the tree is the written order | 3, 4 |
| GenBank export no longer writes `/codon_start` from a stale `_gffPhases` cache; today it can write `3` while the sequence, translation and GFF3 export read frame 1 | one frame per feature | 4 |
| The 5′/3′ partial flags of a remote-only, uniformly minus `join(complement(A),complement(B))` follow evaluation order; today the helper reverses the already-evaluated list (`locationFlags.ts:93`) | §3.4.2.2 evaluation rule | 8 |
| GenBank and GFF3 export omit and name a feature whose output does not read back; today GenBank writes it (F7) or falls back silently (F3), and GFF3 never checks | C11 | 5, 6 |
| GenBank export names each dropped NCBI ambiguity limit; today it drops them without a feature-specific notice (R6-4, F1) | C11 | 5 |
| GenBank export writes a one-part ordered CDS as `order(x)` instead of omitting it, because formatting no longer drops the operator; selection exports still omit it | the recorded condition of 2026-11-18 no longer holds | 5 |
| GFF3 export writes `insdc_location` instead of six private attributes | one decider for the written form | 6 |
| A legacy GFF3 site row with a range or partial marker loses it, with a notice naming it (load-log entry for a format 2 project) | a site has no boundary to carry a range | 3 |
| GFF3 export names a source feature, or a source boundary range, the record-wide region row cannot carry | C11 | 6 |
| A selected fragment of a CDS that keeps every part whole but moves exports the file's phases; today a keyed cache (`_gffPhaseState`) fails its key after the rebase and export recomputes them, which differs only when the file's phases do not follow FMT-11 | phases relative to parts survive a rebase, as the legacy cache does today | 7 |
| A GFF3 feature whose first row is `.` or `?` and that has `-` rows no longer reports strand `.`; it reads its rows' strands, with a notice (load-log entry for a format 2 project) | an unstranded feature cannot have a minus part | 3 |

## Findings this design closes

| Finding | How |
|---|---|
| F3 | the tree is the written order; nothing to fall back from |
| F7 | GenPept omission decided by the read-back check on the wrapped text |
| R6-4, F1 | the range lives on the boundary; INSDC export names its loss |
| R6-3 | no split rows are stored; FMT-11's export rule decides each limit |
| N1, #307 class | transposition copies nothing |
| N2 | no majority vote |
| N3, N4 | no stored per-part strand cache or phase cache outside the tree |
| Project reopen refusals (#316 problem list) | one stored geometry; nothing to disagree with |

Findings 26 and 27 were fixed by PR #331; #332 and #307 are being fixed on the current model and
their tests join the corpus. Findings 28–31, R6-1, R6-2, F2, N5 and N6 are format, frame or editor rules that
the tree makes easier to state but does not fix by itself; each keeps its own fix, checked by its
corpus case.

## Accepted risks

- **Inexpressible written order** (format 2 migration and old GFF3 files): a feature with a
  hand-made `writtenOrder` or `insdc_written_order` loses that order. No Dunceious export writes
  such a value; sequence and protein are unchanged; the log names the envelope change, and the
  original file is untouched.
- **Recursion depth:** the reader, checker and views recurse over the tree, so a crafted project
  or GFF3 attribute nested thousands deep can exhaust the stack. The input is local and the load
  fails with an error the user sees; no data is written.
- **Older apps cannot open format 3:** they refuse with "saved by an earlier version", which
  misnames the cause. The user opens the file in a current version; nothing is lost.
- **Older Dunceious reading a new GFF3 export:** it does not know `insdc_location`, so it reads
  the rows alone and loses sites, `order()`, written order and remote intervals. Dunceious is one
  deployed web app, so an older reader is a stale browser tab; reloading recovers, and the file
  holds the full location.
- **Runtime read-back cost:** one parse per exported feature. Records with tens of thousands of
  features export a little slower; the corpus timing case shows how much.

## Open questions

1. **Where are the #313 review probes?** Searched: git history on every branch, `.code/docs/`,
   `.code/keep/` (including `location-model/`, `canonical-correctness/`,
   `gff3-row-order-and-origin/`), `/tmp`, and the PR #313 and #321 bodies and comments (PR #321
   mentions "a 46-case matrix, 22 earlier probes" and probe names such as `fr2-review-bond4`). No
   copy was found. Without them the corpus starts from the cases listed above.
Settled since the first draft: the migration policy (owner decision 2026-12-08, in
[Project file](#project-file-format-3-and-migration)).

## Rejected alternatives

- **Option B** (keep the fields behind one module) and **option C** (fix each defect): rejected
  by the owner on 2026-11-18.
- **Store Biopython's flat evaluated list instead of a tree.** It cannot hold the written order of
  a nested `complement(join(complement(...)))`, which LOC-6's envelope and text round trip need.
  Biopython itself rejects those forms.
- **Store INSDC text as the canonical form.** Text cannot hold NCBI ambiguity ranges, GFF3 phases
  or unstranded GFF3 features, and every reader would re-parse it.
- **A wrap-span leaf (`start > end`).** INSDC writes a crossing as a join (LOC-6), and GFF3 as an
  extended row, which `gff3Rows` derives without a heuristic. A second representation of the same crossing is
  what #316 is about.
- **Keep the GFF3 private attributes as they are.** Six attributes each encode part of the
  written form and are read by separate code; one attribute read by the one reader cannot
  disagree with itself.
- **Canonicalise the whole tree on every strand edit.** Writing Biopython's canonical form after
  a leaf strand change can move a leaf in written order and create a false origin crossing (the
  #241 symptom). Toggling the leaf's own `complement()` changes nothing else.

## Living documents

At step 9, with each earlier step updating what it changes:

- **locations.md:** LOC-1 to LOC-8 cite the tree, the derived views and the read-back rule; LOC-6
  states that GFF3 features use the same envelope function; LOC-4 names where ranges live.
- **formats.md:** FMT-11 replaces the private attribute list with `insdc_location` and the legacy
  readers; FMT-14 records format 3 and the migration.
- **ARCHITECTURE.md:** the location module in `src/domain/bio/location/`.

## Left to the builder

- Exact notice and report wording, within the meanings above.
- File layout inside `src/domain/bio/location/`.
- Whether `withDerivedGeometry` in steps 3–8 runs eagerly or on demand, as long as only it and the
  modules the guard test lists write an old field.
