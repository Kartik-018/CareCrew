import { Fragment } from 'react';

const LINK = /(https?:\/\/[^\s]+)/;

/** Message text with web addresses made clickable. Everything else stays plain text. */
export function LinkedText({ text }: { text: string }) {
  return text.split(LINK).map((part, index) =>
    LINK.test(part) ? (
      <a key={index} href={part} target="_blank" rel="noreferrer" className="text-primary break-all underline">
        {part}
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
