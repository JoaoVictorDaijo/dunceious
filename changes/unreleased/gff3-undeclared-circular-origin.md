---
type: Fixed
---
Read a GFF3 row that ends past the end of a circular sequence as crossing the origin when the file does not declare the landmark circular, instead of attaching it with an empty sequence.
Refuse a GFF3 circular declaration whose length differs from the sequence, and accept Is_circular=true on any landmark row type.
