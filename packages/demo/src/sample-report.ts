/** A small, valid one-page PDF for demos. The text says plainly that it is not a real report. */
export function sampleReport(clinic: string): Uint8Array {
  const lines = [
    { size: 20, text: clinic },
    { size: 12, text: 'SAMPLE REPORT - DEMO DATA ONLY' },
    { size: 12, text: 'This file was made for a demonstration.' },
    { size: 12, text: 'It does not belong to a real person and contains no results.' },
  ];
  const escape = (text: string) => text.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, (character) => `\\${character}`);
  const content = `BT 72 760 Td ${lines.map(({ size, text }) => `/F1 ${size} Tf (${escape(text)}) Tj 0 -32 Td`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return new TextEncoder().encode(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}
