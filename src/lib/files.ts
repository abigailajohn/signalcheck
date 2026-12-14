"use client";

// Text extraction happens in the browser. Files are never uploaded as files.

export const ACCEPT = ".txt,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_BYTES = 2 * 1024 * 1024;

export async function readTranscript(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (file.size > MAX_BYTES) throw new Error("File is over 2 MB");
  if (name.endsWith(".txt")) return (await file.text()).trim();
  if (name.endsWith(".docx")) {
    const mammoth = (await import("mammoth")).default;
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value.trim();
  }
  throw new Error("Only TXT and DOCX");
}
