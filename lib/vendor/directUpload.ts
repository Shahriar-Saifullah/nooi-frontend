/**
 * Product photos and 3D models straight to storage — lib/vendor/directUpload.ts
 * ============================================================================
 * Vercel caps a request at 4.5 MB, so a .glb (or a large phone photo) sent
 * through our API failed with "Request Entity Too Large", which the page then
 * showed as a JSON error. The browser now gets a one-time signed link
 * (POST /api/vendor/upload/signed) and uploads the file to Supabase Storage
 * itself. Returns the file's public URL.
 */

import { createClient } from "@/utils/supabase/client";

export async function uploadProductFile(file: File, kind: "model" | "image"): Promise<string> {
  const supabase = createClient();
  let token: string | undefined;
  try { token = (await supabase.auth.getSession()).data.session?.access_token; } catch { /* cookie auth */ }
  const res = await fetch("/api/vendor/upload/signed", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ name: file.name, size: file.size, kind }),
  });
  const data = await res.json().catch(() => ({ success: false, error: `Upload failed (${res.status}).` }));
  if (!res.ok || !data.success) throw new Error(data.error || "Upload failed.");
  const contentType = file.type || (kind === "model" ? "model/gltf-binary" : "application/octet-stream");
  const { error } = await supabase.storage.from("vendor-assets").uploadToSignedUrl(data.path, data.token, file, { contentType });
  if (error) {
    throw new Error(/exceeded|too large|maximum/i.test(error.message)
      ? (kind === "model" ? "The 3D model is too large for storage. Make it smaller (under 50 MB) and try again." : "The photo is too large. Use one under 15 MB.")
      : `Upload failed: ${error.message}`);
  }
  return data.url as string;
}
