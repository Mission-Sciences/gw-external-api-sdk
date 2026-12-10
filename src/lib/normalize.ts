/**
 * Input normalization utilities for the General Wisdom SDK.
 */

/**
 * Strip double-quoted inline nickname tokens from a subject description before
 * entity resolution.
 *
 * Many public figures are referenced with quoted nicknames embedded in their
 * full name (e.g. `Carlton "Bubba" Fox`). The identification API does not
 * normalise these, which causes missed or failed resolution. This function
 * removes single-word quoted tokens that appear flanked by other word characters
 * on both sides, leaving the canonical name intact.
 *
 * Examples:
 *   `'John "Bubba" Smith'`     → `'John Smith'`
 *   `'Jane "JJ" Doe, CEO'`     → `'Jane Doe, CEO'`
 *   `'"Acme" Corp'`            → `'"Acme" Corp'` (leading quote — not flanked, preserved)
 *   `'Google "AI" Division'`   → `'Google Division'`
 */
export function normalizeSubjectDescription(text: string): string {
  // Match a double-quoted single word (no spaces inside) that is both:
  // - preceded by a word character (end of a name token)
  // - followed by a whitespace character or comma that starts the next token
  // Replace with nothing and collapse any resulting double-spaces.
  return text
    .replace(/(?<=\w)\s+"[^"\s]+"(?=[\s,])/g, '')
    .replace(/  +/g, ' ')
    .trim();
}
