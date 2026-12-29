import { NextResponse, type NextRequest } from "next/server";

/**
 * The Content-Security-Policy: tells the browser that only our own code may run, and that nothing
 * on the page may talk to another website. If bad code ever got in, for example through a hacked
 * package, it couldn't load more of itself or send the open notes away.
 *
 * Every page view gets a new random `nonce`. Next.js and app/layout.tsx put it on our scripts;
 * a script without it doesn't run.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = policyFor(nonce);

  // Next.js reads the nonce from the request.
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

const isDev = process.env.NODE_ENV === "development";

const policyFor = (nonce: string) =>
  Object.entries({
    "default-src": "'none'",
    // wasm: turning the password into a key (hash-wasm). eval: only React's error messages in development.
    "script-src": `'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    // The editor and the messages add their own styles. Styles can't read notes or send anything.
    "style-src": "'self' 'unsafe-inline'",
    "connect-src": "'self'",
    "img-src": "'self' data: blob:",
    "font-src": "'self'",
    "manifest-src": "'self'",
    "worker-src": "'self'",
    "form-action": "'self'",
    "base-uri": "'none'",
    // No other website can show this one inside itself and catch the clicks.
    "frame-ancestors": "'none'",
  })
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");

/** Pages only: not the API, the share address or files. */
export const config = { matcher: "/((?!api/|_next/|share$|.*\\.).*)" };
