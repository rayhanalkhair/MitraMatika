import type { NextRequest } from "next/server";
import { protect } from "@/features/auth";
import { CSP_REPORT_ONLY_HEADER, buildCsp, newNonce } from "@/lib/csp";

export async function proxy(request: NextRequest) {
  // A fresh nonce per request (the page is always rendered dynamically). The policy is
  // Report-Only: the browser reports in its console and blocks nothing (see lib/csp.ts).
  const nonce = newNonce();
  const policy = buildCsp({ nonce, dev: process.env.NODE_ENV === "development" });
  // Next.js reads the nonce from the REQUEST headers to mark its own scripts and styles; the same
  // header on the response is what the browser applies.
  const forwarded = new Headers(request.headers);
  forwarded.set("x-nonce", nonce);
  forwarded.set(CSP_REPORT_ONLY_HEADER, policy);
  const response = await protect(request, undefined, forwarded);
  response.headers.set(CSP_REPORT_ONLY_HEADER, policy);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|pdfjs/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
