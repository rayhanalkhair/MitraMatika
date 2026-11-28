// The Content-Security-Policy of the pages, in REPORT-ONLY mode (security review CLIENT-1): the
// browser tells its console what the policy would block and blocks nothing. There is no report
// endpoint on purpose (a public endpoint that accepts reports is a new attack surface); violations
// are read in the browser console on the Preview before enforcement is decided.
// Built per request by proxy.ts with a fresh nonce, which Next.js reads from the request header to
// mark its own scripts and styles (docs: guides/content-security-policy).

export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";

// The object store the browser talks to directly: uploads (signed PUT) and the images a file link
// redirects to. Any account's R2 endpoint; the account is not part of the policy on purpose.
const R2 = "https://*.r2.cloudflarestorage.com";

/** A fresh, unguessable value for one response (16 random bytes, base64). */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function buildCsp({ nonce, dev }: { nonce: string; dev: boolean }): string {
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic' lets a nonced script load the chunks it needs; nothing else runs.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    // KaTeX output and React's style props write inline style attributes.
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' blob: data: ${R2}`,
    "font-src 'self' data:",
    `connect-src 'self' ${R2}${dev ? " ws: wss:" : ""}`,
    // The pdf viewer's worker (pdfjs) is a same-origin file and a blob.
    "worker-src 'self' blob:",
    // The assessment preview is a sandboxed srcdoc frame of this origin.
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ];
  return directives.join("; ");
}
