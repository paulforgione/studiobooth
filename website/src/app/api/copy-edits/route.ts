import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const EDITS_FILE = path.join(process.cwd(), ".copy-edits.json");

function isDev(): boolean {
  return process.env.NODE_ENV === "development";
}

export async function GET() {
  if (!isDev()) {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }
  try {
    const raw = await fs.readFile(EDITS_FILE, "utf-8");
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json({ updatedAt: null, pageUrl: null, edits: [] });
  }
}

export async function POST(request: Request) {
  if (!isDev()) {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }
  try {
    const payload = await request.json();
    const out = {
      updatedAt: new Date().toISOString(),
      pageUrl: typeof payload?.pageUrl === "string" ? payload.pageUrl : null,
      edits: Array.isArray(payload?.edits) ? payload.edits : [],
    };
    await fs.writeFile(EDITS_FILE, JSON.stringify(out, null, 2) + "\n", "utf-8");
    return NextResponse.json({ ok: true, count: out.edits.length, file: ".copy-edits.json" });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to save edits" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  if (!isDev()) {
    return NextResponse.json({ error: "Not available in production" }, { status: 404 });
  }
  try {
    await fs.unlink(EDITS_FILE);
  } catch {
    // Already clean
  }
  return NextResponse.json({ ok: true });
}
