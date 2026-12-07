// Who is on the other end of a request, for per-address limits. A forwarded
// address (X-Forwarded-For) is only believed when the request came from this
// machine, which is how the GCP setup runs: Caddy on the same VM proxies to a
// server bound to 127.0.0.1. Anyone reaching the server directly cannot claim
// another address by sending the header themselves.

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** @param {import('node:http').IncomingMessage} request @returns {string} */
export function clientAddress(request) {
  const direct = String(request.socket?.remoteAddress ?? '');
  const forwarded = request.headers?.['x-forwarded-for'];
  if (LOOPBACK.has(direct) && forwarded) {
    // The proxy appends the address it saw, so the last entry is the one to trust.
    const last = String(forwarded).split(',').map(part => part.trim()).filter(Boolean).pop();
    if (last) return last;
  }
  return direct || 'unknown';
}
