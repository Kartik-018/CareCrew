import 'server-only';
import type { StoredFileType } from '@carecrew/office';

/** Saves private text as a file on the person's computer. */
export function downloadResponse({ fileName, content }: { fileName: string; content: string }, type: string): Response {
  return new Response(content, {
    headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${fileName}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  });
}

/** Shows a private file. It is never stored by the browser or a proxy, and its type cannot be guessed as something else. */
export function fileResponse(file: { content: Uint8Array; type: StoredFileType }): Response {
  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': file.type,
      'Content-Disposition': 'inline; filename="file"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
