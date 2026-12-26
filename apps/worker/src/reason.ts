/** The first cause, such as "connect ECONNREFUSED", is more useful than the failed query around it. */
export function reasonOf(error: unknown): string {
  let first = error;
  while (first instanceof Error && first.cause !== undefined) first = first.cause;
  if (first instanceof AggregateError) first = first.errors[0];
  const reason = first instanceof Error ? first.message : String(first);
  return /certificate/i.test(reason) ? `${reason}. If the database host signs its own certificate, put that certificate in DATABASE_CA_CERT in .env` : reason;
}
