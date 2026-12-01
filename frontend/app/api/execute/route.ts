import { NextResponse } from 'next/server';

// Proxies code execution to a self-hosted Piston instance (the public
// emkc.org API is allowlist-only, and Piston sends no CORS headers).
const PISTON_URL = process.env.PISTON_URL ?? 'http://localhost:2000';

export async function POST(req: Request) {
  try {
    const res = await fetch(`${PISTON_URL}/api/v2/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: await req.text(),
    });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return NextResponse.json(
      { message: `Code runner unreachable at ${PISTON_URL}. Is the piston container running?` },
      { status: 502 }
    );
  }
}
