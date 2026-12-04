import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth/dal";

/** The face detection model files (from the @vladmandic/face-api package), for signed-in users' browsers. */
const FILES = new Set([
  "tiny_face_detector_model-weights_manifest.json", "tiny_face_detector_model.bin",
  "face_landmark_68_model-weights_manifest.json", "face_landmark_68_model.bin",
  "face_recognition_model-weights_manifest.json", "face_recognition_model.bin",
]);

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  if (!(await currentUser())) return new NextResponse(null, { status: 401 });
  const { file } = await ctx.params;
  if (!FILES.has(file)) return new NextResponse(null, { status: 404 });
  const bytes = await fs.readFile(path.join(process.cwd(), "node_modules", "@vladmandic", "face-api", "model", file));
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.endsWith(".json") ? "application/json" : "application/octet-stream",
      "Cache-Control": "private, max-age=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
