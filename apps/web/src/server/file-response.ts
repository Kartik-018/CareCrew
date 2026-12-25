import 'server-only';
import type { StoredFileType } from '@carecrew/office';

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
