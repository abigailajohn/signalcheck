import "server-only";
import { NextResponse } from "next/server";
import { ModelError, RateLimited } from "./llm";
import type { CallLog } from "./types";

export function errorResponse(e: unknown) {
  const calls = (e as { calls?: CallLog[] }).calls ?? [];
  if (e instanceof RateLimited)
    return NextResponse.json({ ok: false, error: "rate_limited", retryAfter: e.retryAfter, calls }, { status: 429 });
  if (e instanceof ModelError)
    return NextResponse.json({ ok: false, error: e.message, calls }, { status: e.status });
  console.error(JSON.stringify({ evt: "route_error", message: String((e as Error)?.message ?? e).slice(0, 200) }));
  return NextResponse.json({ ok: false, error: "Something went wrong on the server.", calls }, { status: 500 });
}
