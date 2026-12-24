# Advanced practice bank, version 1

This pack contains 655 original single-choice questions: five for each of the 131 chapters of the twelve mathematics/science textbooks for grades 4–9. Difficulty 3 is conceptual application; difficulty 5 is challenge/reasoning. These are not reproduced official entrance-exam questions. Authorship and content review are by the OpenBot assistant; there is no claim of independent human teacher approval. The authorized manager is recorded as the publishing operator, with this distinction explicitly recorded in every question's review note and version provenance.

The curriculum in `server/data/advanced-questions-v1.json` was reconciled with the actual source-PDF tables of contents. Each source hash is checked before live import. Page references identify supporting concepts, not a verbatim source for an original question. Science 6 includes the previously omitted chapter 14. Math 5 uses physical PDF page = printed page; its previous offset of six was incorrect. Existing Math 5 notes move by six so that their content remains attached to the same physical sheet. The PDF has 208 physical pages; the chapter ends at educational page 205, with the remaining backmatter excluded from educational selection.

Validation completed:

- Structural validation and distinct question-family checks for all 655 items.
- Content/answer/explanation review; 78 targeted item/distractor revisions and 31 further option-set refinements.
- 172 independently computed numeric answer checks in `scripts/check-advanced-answer-arithmetic.py`.
- Isolated API cycles for every chapter: create five questions, answer, submit, view a report, reject an exhausted-bank fallback, and retry only explicitly selected mistakes.
- The same cycles on an isolated production database snapshot, with test credentials changed only in that copy. Legacy question content and exam-question snapshots are checked unchanged. Idempotent import and preservation of page notes are checked.

The bank is finite: a newly created practice exam does not reuse a previously reserved/seen question or a numeric-only variant. Exhaustion produces an explicit shortage/error; it never substitutes an easy question or a question from a different book/chapter. Existing exam snapshots and reports are preserved. Explicit mistakes retry and reopening existing exams remain available. The initial advanced pack is multiple-choice; descriptive-only selection is disabled when no reviewed descriptive questions exist for a book.

Import is explicit, not a startup migration. After taking a database backup, set `ROSHD_PACK_OPERATOR_ID` to the authorized active manager/admin ID and run `node scripts/import-advanced-questions.mjs`. In production also set `ROSHD_TEXTBOOKS_DIR` to the actual library directory for PDF-byte hash verification. Reimport of the same pack is idempotent; changing an already-imported pack is rejected. Publish a new reviewed version for later changes.
