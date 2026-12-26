/** "+919876543210" becomes "+91 ••••• ••210". */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length < 7 ? '•••' : `+${digits.slice(0, 2)} ••••• ••${digits.slice(-3)}`;
}

/** "Rohan Shah" becomes "R•••• S•••". */
export function maskName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => {
      const letters = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(word)].map((part) => part.segment);
      return `${letters[0] ?? ''}${'•'.repeat(Math.min(4, Math.max(1, letters.length - 1)))}`;
    })
    .join(' ');
}

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Removes identifiers from free text before it is logged. `names` are the people known to be involved. */
export function maskText(text: string, names: readonly string[] = []): string {
  const words = names.flatMap((name) => name.split(/\s+/)).filter((word) => word.length > 1);
  // Links and email addresses can contain names, so they are removed first.
  const withoutLinks = text.replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
  const withoutNames = words.reduce(
    (rest, word) => rest.replace(new RegExp(`(?<![\\p{L}\\p{M}])${escapePattern(word)}(?![\\p{L}\\p{M}])`, 'giu'), '[name]'),
    withoutLinks,
  );
  // An hour after a month is the time of a visit, not a year of birth.
  return withoutNames
    .replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, '[date]')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?[-/. ]*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/., ]*\d{2,4}\b(?!:\d|\s*[ap]m\b)/gi, '[date]')
    .replace(/\+?\d(?:[\s-]?\d){5,}/g, '[number]');
}
