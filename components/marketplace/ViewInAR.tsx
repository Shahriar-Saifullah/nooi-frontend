"use client";

/**
 * "View in AR" on a product page (client brief bug #4 / M9).
 * ----------------------------------------------------------------------------
 * Uses Google's <model-viewer>, loaded from jsDelivr only on phones (its own
 * three.js copy would clash with ours as an npm dependency):
 *   iPhone / iPad   Quick Look — model-viewer turns the GLB into USDZ itself
 *   Android         Scene Viewer (or WebXR)
 * The model is scaled to the listing's real size (Tripo models have no real
 * scale) and placed at that size: ar-scale="fixed".
 * On a computer it says to open the page on a phone instead.
 */

import React, { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";

const SRC = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
let loading: Promise<void> | null = null;
function loadModelViewer(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (customElements.get("model-viewer")) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.type = "module"; s.src = SRC; s.crossOrigin = "anonymous";
    s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error("AR viewer could not load")); };
    document.head.appendChild(s);
  });
  return loading;
}

const isPhone = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

type MV = HTMLElement & { activateAR?: () => Promise<void>; canActivateAR?: boolean; getDimensions?: () => { x: number; y: number; z: number } };

export default function ViewInAR({ glbUrl, title, sizeCm, arabic = false }: {
  glbUrl: string; title: string; sizeCm?: { w: number; d: number; h: number } | null; arabic?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mv = useRef<MV | null>(null);
  const [phone, setPhone] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const p = isPhone();
    // the device is only known in the browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhone(p);
    if (!p || !host.current) return;
    let alive = true;
    loadModelViewer().then(() => {
      if (!alive || !host.current) return;
      const el = document.createElement("model-viewer") as MV;
      el.setAttribute("src", glbUrl);
      el.setAttribute("ar", "");
      el.setAttribute("ar-modes", "webxr scene-viewer quick-look");
      el.setAttribute("ar-scale", "fixed");
      el.setAttribute("alt", title);
      el.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";
      el.addEventListener("load", () => {
        // scale to the listing's real size: the longest side matches
        const dims = el.getDimensions?.();
        if (dims && sizeCm) {
          const cur = Math.max(dims.x, dims.y, dims.z), target = Math.max(sizeCm.w, sizeCm.d, sizeCm.h) / 100;
          if (cur > 0 && target > 0) { const k = target / cur; el.setAttribute("scale", `${k} ${k} ${k}`); }
        }
        if (alive) setReady(true);
      });
      host.current.appendChild(el);
      mv.current = el;
    }).catch(e => { if (alive) setErr(e.message); });
    return () => { alive = false; mv.current?.remove(); mv.current = null; };
  }, [glbUrl, title, sizeCm]);

  const t = arabic
    ? { view: "شاهدها في غرفتك (AR)", desktop: "افتح هذه الصفحة على هاتفك لتراها في غرفتك بالواقع المعزز.", loading: "جارٍ التحميل…", unsupported: "هاتفك لا يدعم الواقع المعزز." }
    : { view: "View in your room (AR)", desktop: "Open this page on your phone to see it in your room in AR, at its real size.", loading: "Loading…", unsupported: "This phone doesn't support AR." };

  if (phone === null) return null;
  if (!phone) {
    return (
      <span className="flex items-center gap-2 text-[11.5px] text-[#8E9493]">
        <Smartphone size={13} /> {t.desktop}
      </span>
    );
  }
  return (
    <div ref={host} className="relative">
      <button
        type="button"
        disabled={!ready}
        onClick={() => {
          const el = mv.current;
          if (!el?.activateAR) return;
          if (el.canActivateAR === false) { setErr(t.unsupported); return; }
          el.activateAR().catch(() => setErr(t.unsupported));
        }}
        className="flex items-center gap-2 rounded-full border border-[#D5DBDA] bg-white px-4 py-2 text-[12.5px] font-medium text-[#004643] hover:bg-[#F1F4F4] disabled:opacity-50"
      >
        <Smartphone size={14} /> {ready ? t.view : t.loading}
      </button>
      {err && <span className="mt-1 block text-[11.5px] text-[#812F28]">{err}</span>}
    </div>
  );
}
