/**
 * POST /api/vendor/upload/signed — a one-time upload link for a product file
 * ----------------------------------------------------------------------------
 * Vercel refuses request bodies over 4.5 MB before our code runs ("Request
 * Entity Too Large"), so 3D models and large photos can't pass through
 * /api/vendor/upload. Instead the browser asks here for a signed upload URL
 * and sends the file straight to Supabase Storage (lib/vendor/directUpload).
 *
 * Body: { name, size, kind: "model" | "image" } → { path, token, url }
 */

import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { resolveVendorUser } from "@/app/api/vendor/_utils/auth";

const MAX_MODEL_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const BUCKET = "vendor-assets";

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return NextResponse.json({ success: false, error: "Storage not configured." }, { status: 500 });
    const { userId } = await resolveVendorUser(req, {});
    if (!userId) return NextResponse.json({ success: false, error: "Not authenticated. Please sign in." }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const kind = body.kind === "model" ? "model" : "image";
    const name = String(body.name ?? "file").slice(0, 120);
    const size = Number(body.size) || 0;
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    if (kind === "model" && ext !== "glb") return NextResponse.json({ success: false, error: "Please select a valid .glb 3D model file." }, { status: 400 });
    if (kind === "image" && !["jpg", "jpeg", "png", "webp", "avif"].includes(ext)) return NextResponse.json({ success: false, error: "Use a JPG, PNG or WebP photo." }, { status: 400 });
    const max = kind === "model" ? MAX_MODEL_BYTES : MAX_IMAGE_BYTES;
    if (size > max) {
      return NextResponse.json({ success: false, error: kind === "model" ? "The 3D model must be under 50 MB." : "Each photo must be under 15 MB." }, { status: 400 });
    }

    const admin = createAdminClient(supabaseUrl, serviceRoleKey);
    const safe = name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const path = `products/${userId}/${kind === "model" ? "models" : "images"}/${Date.now()}-${safe}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return NextResponse.json({ success: false, error: `Upload failed: ${error?.message ?? "no link"}` }, { status: 500 });
    const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path);
    return NextResponse.json({ success: true, path: data.path, token: data.token, url: pub.publicUrl });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.error("[Vendor signed upload]", err);
    return NextResponse.json({ success: false, error: err?.message || "Upload failed." }, { status: 500 });
  }
}
