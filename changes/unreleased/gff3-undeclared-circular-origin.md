---
type: Fixed
---
Read a GFF3 row that ends past the end of a circular sequence as crossing the origin when the file does not declare the landmark circular, instead of attaching it with an empty sequence, and keep every base of a row that covers the whole molecule.
Refuse GFF3 circular declarations that disagree with each other, with ##sequence-region or with the sequence length, and rows that start past the end of a circular landmark or cover more than one turn.
