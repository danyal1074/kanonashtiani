import { normalizeText } from './qb-validator.js';

// Difficulty labels in imported/generated banks are not evidence of review.
// Advanced practice only uses a version with a recorded publication review.
// Curated packs explicitly disclose assistant authorship/review in their audit log.
export const ADVANCED_QUESTION_SQL = `q.difficulty IN (3,4,5) AND q.reviewed_by IS NOT NULL
  AND q.reviewed_at IS NOT NULL AND q.reviewed_at >= q.updated_at`;

export function questionFamilyKey(q) {
  const stem = normalizeText(q.stem).replace(/\d+(?:[./]\d+)?/g, '#').replace(/\s+/g, ' ').trim();
  return `${q.type}:${stem}:${q.assets_json || '[]'}`;
}
