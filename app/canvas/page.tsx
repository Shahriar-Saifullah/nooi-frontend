"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Search, Minus, Plus, RotateCcw, Sofa,
  ChevronLeft, Share2, Download,
  SlidersHorizontal, Loader2, RotateCw, Trash2, Crosshair,
  Image as ImageIcon, Box,
  Video, Pause, Play, Square, Circle,
  Link2, Check, X, Camera, Maximize2, ArrowLeftRight, Undo2, Redo2,
  Ruler, Sparkles, Sun, DoorOpen, FileText, CookingPot, ArrowUpDown, Eye,
} from "lucide-react";
import { startCanvasRecording, stopAndDownload, type RecordingSession } from "@/lib/walkthrough-recorder";
import CanvasPromptBox from "@/components/CanvasPromptBox";
import FloorplanPolygonOverlay from "@/components/FloorplanPolygonOverlay";
import FurnitureLibrary, { DND_MIME } from "@/components/FurnitureLibrary";
import { useShopCatalogVersion } from "@/lib/furniture/shopCatalog";
import { planRoomLayout } from "@/lib/placement/roomLayout";
import { listShopItems, ensureShopItems, shopId } from "@/lib/furniture/shopCatalog";
import { parseBudget } from "@/lib/furniture/budget";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/money";
import { useCartStore } from "@/lib/store/cart.store";
import FurnitureInspector from "@/components/FurnitureInspector";
import FurnitureListPanel from "@/components/FurnitureListPanel";
import {
  catalogById, FURNITURE_CATALOG, MATERIAL_PRESETS, CATEGORY_LABELS, typeById, type CatalogItem, type FurnitureCategory,
} from "@/lib/furniture/catalog";
import RoomHeightsPanel from "@/components/RoomHeightsPanel";
import { isLightFixture } from "@/components/LightingRig";
import VisibilityPanel from "@/components/VisibilityPanel";
import {
  EMPTY_HIDDEN, LIGHTING, cleanHidden, isHidden, nothingHidden, pruneHidden, toggleGroup, toggleItem, toggleKitchen as toggleKitchenHidden, toggleType,
  visibilityRows, type HiddenSet,
} from "@/lib/scene/visibility";
import { cleanCeiling, DEFAULT_CEILING_M, MAX_CEILING_M, MIN_CEILING_M } from "@/lib/walls/heights";
import {
  snapToWall, resolveCollision, prefersWall, pointInPoly, pushOutOfWalls,
  planWallsToWorld, settleClearOfWalls, roomAt,
  type WorldWall, type Footprint, type Poly,
} from "@/lib/placement/snap";
import {
  WALL_SURFACES, SURFACE_CATEGORY_LABELS, activeSurfaceCategories,
  floorSurfaces as floorSurfaceOptions,
  type SurfaceCategory,
} from "@/lib/surfaces/catalog";
import { DOOR_FINISHES } from "@/lib/surfaces/doors";
import type { ThreeSceneHandle, CameraViewPreset } from "@/components/ThreeSceneV2";
import type { PathTracerStats } from "@/components/PathTracerLayer";
import {
  DEFAULT_LIGHTING, type LightingSettings,
} from "@/components/LightingRig";
import { useRendererBackend } from "@/lib/three/rendererBackend";
import { capturePanoPair } from "@/lib/panoTest";
import { useProjectStore } from "@/lib/store";
import PhotoRenderButton from "@/components/PhotoRenderButton";
import TourButton from "@/components/tour/TourButton";
import { PANEL_STYLES, cleanPanelSpec, type PanelSpec, type PanelStyle } from "@/lib/walls/panelling";
import type { CeilingSpec } from "@/lib/walls/ceiling";
import { listRenders } from "@/lib/api/renders";
import { getProject, saveFurniture, toggleShare, aiFurnish, renderScene, saveDimensions, saveRooms, saveWalls, saveThumbnail } from "@/lib/api/projects";
import { rememberProjectThumb } from "@/lib/projectThumb";
import { type GridRoom } from "@/components/RoomLayoutGrid";
import type { PlacedFurniture, WallHandleDragEvent } from "@/components/ThreeSceneV2";
import WallSizeFields from "@/components/WallSizeFields";
import {
  beginEndDrag, beginBodyDrag, applySession, setWallLength, setWallThickness, wallSize,
  type WallSession,
} from "@/lib/walls/wallEdit";
import { makeFrame } from "@/lib/geometry/planFrame";
import { WALL_T_MIN, WALL_T_MAX } from "@/lib/placement/snap";
import { buildFurnitureSheet } from "@/lib/export/furnitureSheet";
import { pieceSizeCm } from "@/lib/furniture/size";
import { addCartLine, shopListing, shopPiecePrice } from "@/lib/listings/cartLine";
import ArrayPanel, { DEFAULT_ARRAY, type ArrayConfig } from "@/components/ArrayPanel";
import ControlsHelp from "@/components/ControlsHelp";
import KitchenPanel from "@/components/KitchenPanel";
import type { KitchenSelection } from "@/components/KitchenLayer";
import { DEFAULT_KITCHEN_STYLE } from "@/lib/kitchen/materials";
import {
  addModuleAt, changeRun, frameOf, hobProblems, newModule, runEdits, runProblem,
  type HobProblem, type KitchenData, type KitchenRun, type ModuleKind,
} from "@/lib/kitchen/model";
import { WINDOW_STYLES, FRAME_FINISHES, DEFAULT_WINDOW_STYLE, DEFAULT_FRAME, type WindowStyle, type FrameFinish } from "@/lib/walls/windowStyles";
import { rowSpots, gridSpots, aroundSpots, spotProblem, type Spot } from "@/lib/placement/array";
import { roomPolygonScene } from "@/lib/export/furnitureSheet";
import { fitsInRoom as fitsInRoomBox } from "@/lib/listings/size";
import type { BlockedFront } from "@/lib/production/corners";
import {
  openingKey, openingSpan, placeOpening, wallIndexOf, openingsAfterWallDelete,
  type PlanOpening, type OpeningType,
} from "@/lib/walls/openings";

// ─── Lazy-load Three.js (no SSR — Three.js requires browser APIs) ─────────────
const ThreeSceneV2 = dynamic(() => import("@/components/ThreeSceneV2"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-[#1a1f1e]">
      <div className="flex flex-col items-center gap-3">
        <Loader2 size={24} className="animate-spin text-[#c7de7d]" />
        <p className="text-[13px] text-white/60 font-medium">Loading 3D scene…</p>
      </div>
    </div>
  ),
});

// ─── Furniture catalogue ──────────────────────────────────────────────────────

const FALLBACK_COLORS = ["#c3f4f0", "#b9eac5", "#87ddd7", "#f7dfad", "#d5dbda", "#ffc9c0"];

function toGridRoom(room: any, index: number): GridRoom & {
  width?: number; length?: number; height?: number; ceiling?: unknown;
} {
  return {
    id: room.id, name: room.name,
    color: room.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length],
    box: room.box, polygon: room.polygon,
    gridRow: room.gridRow, gridCol: room.gridCol,
    rowWeight: room.rowWeight, colWeight: room.colWeight,
    // NOOI-21: the real measurements were dropped here, which is why they
    // could not be edited after the plan was analysed. They drive the whole
    // world scale, so they have to survive into the canvas.
    width: room.width, length: room.length, height: room.height,
    // the ceiling design (lib/walls/ceiling) — dropped here, it would vanish
    // on the next reload exactly as the measurements once did
    ...(room.ceiling ? { ceiling: room.ceiling } : {}),
  };
}

const WALL_PAINTS = [
  "#f2f0ec", "#ffffff", "#e8e4d8", "#d9c8b4", "#c9a227", "#b96a4b",
  "#8a9a5b", "#4f6d5a", "#004643", "#6c7a89", "#3b4a6b", "#2f2f2f",
];

export default function CanvasPage() {
  const router = useRouter();
  // Re-render when vendor products in the room finish loading, so the
  // furniture list and inspector show their names, photos and sizes.
  useShopCatalogVersion();
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [rightTab, setRightTab] = useState<"elements" | "edit">("elements");
  const [zoom, setZoom] = useState(100);
  const [mounted, setMounted] = useState(false);

  const { currentProject, setProjectRooms, setProject } = useProjectStore();
  const [rooms, setRooms] = useState<Array<GridRoom & {
    width?: number; length?: number; height?: number;
  }>>([]);
  const [buildingPerimeter, setBuildingPerimeter] = useState<[number,number][] | null>(null);
  const [rfWalls, setRfWalls] = useState<Array<{x1:number;y1:number;x2:number;y2:number;thickness:number}>>([]);
  const [openings, setOpenings] = useState<PlanOpening[]>([]);
  const [imageSize, setImageSize] = useState<{width:number;height:number} | null>(null);
  const [fetchedRooms, setFetchedRooms] = useState<any[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  // session render history: newest first. `source` is the 3D capture that
  // produced a scene render, enabling the before/after compare.
  const [renders, setRenders] = useState<{ url: string; source?: string; at: number }[]>([]);
  // Earlier photo renders of this project are kept on the server: list them
  // when a project opens, after this session's (the strip is newest first).
  const rendersProjectId = currentProject?.id;
  useEffect(() => {
    if (!rendersProjectId) return;
    let live = true;
    listRenders(rendersProjectId).then(res => {
      if (!live || !res.success) return;
      const past = res.data.items
        .filter(r => r.status === "done" && r.url)
        .map(r => ({ url: r.url!, at: Date.parse(r.finishedAt ?? r.createdAt) || 0 }));
      setRenders(prev => {
        const have = new Set(prev.map(p => p.url));
        return [...prev, ...past.filter(p => !have.has(p.url))];
      });
    }).catch(() => { /* renders are optional */ });
    return () => { live = false; };
  }, [rendersProjectId]);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [isGeneratingRender, setIsGeneratingRender] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [placedFurniture, setPlacedFurniture] = useState<PlacedFurniture[]>([]);
  // what is hidden in the 3D view (lib/scene/visibility), saved with the project
  const [hidden, setHidden] = useState<HiddenSet>(EMPTY_HIDDEN);
  const sceneRef = useRef<ThreeSceneHandle>(null);
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);
  const [isDragOverCanvas, setIsDragOverCanvas] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  // ── Toast notifications ──────────────────────────────────────────────────
  const [toast, setToast] = useState<string | null>(null);
  const [toastAction, setToastAction] = useState<{ label: string; onClick: () => void } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Walkthrough state ────────────────────────────────────────────────────
  const [walkthroughActive, setWalkthroughActive] = useState(false);
  const [walkthroughPaused, setWalkthroughPaused] = useState(false);
  const [walkthroughProgress, setWalkthroughProgress] = useState(0);
  const [walkthroughStatusText, setWalkthroughStatusText] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const recorderSessionRef = useRef<RecordingSession | null>(null);

  useEffect(() => { setMounted(true); }, []);

  // the project's saved data has arrived (used by ?place=)
  const [projectReady, setProjectReady] = useState(false);

  // ── Open a specific project from the dashboard (?projectId=…) ─────────────
  // The store may still hold a different project from an earlier session;
  // the URL param is the source of truth when present.
  useEffect(() => {
    if (!mounted) return;
    const pid = new URLSearchParams(window.location.search).get("projectId");
    if (!pid || pid === currentProject?.id) return;
    // clear any stale scene state from a previously open project
    setRooms([]);
    setFetchedRooms([]);
    setPlacedFurniture([]);
    setHidden(EMPTY_HIDDEN);
    setRfWalls([]);
    setOpenings([]);
    setWallColors({});
    setWallSurfaces({});
    setFloorSurfaces({});
    setSelectedFloorRoomId(null);
    setDoorFinishes({});
    setKitchen({ runs: [], style: DEFAULT_KITCHEN_STYLE });
    kitchenLoaded.current = false;
    setSelectedWall(null);
    setSelectedDoor(null);
    // critical: without this, the empty furniture array above would pass the
    // auto-save guard and wipe the incoming project's saved furniture
    furnitureLoaded.current = false;
    // stub with just the id — the main load effect fetches the rest
    setProject({ id: pid } as any);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  useEffect(() => {
    if (!mounted) return;
    const haveStoreRooms = (currentProject?.rooms?.length ?? 0) > 0;
    if (haveStoreRooms) {
      // Use detected coordinates directly — do NOT relayout
      setRooms(currentProject!.rooms!.map(toGridRoom).filter((r: GridRoom) => r.box || r.polygon));
    }
    if (currentProject?.id) {
      // ALWAYS fetch room_data: walls, openings, and image_size live only in
      // the project record — without them the 3D view has floors but no walls.
      // (Previously this fetch was skipped whenever the store already had
      // rooms, i.e. exactly when arriving fresh from project creation.)
      if (!haveStoreRooms) setLoadingRooms(true);
      getProject(currentProject.id)
        .then(p => {
          const apiRooms = p.room_data?.rooms ?? [];
          if (apiRooms.length > 0) setFetchedRooms(apiRooms);
          const savedFurniture = (p.room_data as any)?.furniture;
          if (Array.isArray(savedFurniture) && savedFurniture.length > 0) {
            setPlacedFurniture(savedFurniture);
            furnitureLoaded.current = true;
          }
          const savedWallColors = (p.room_data as any)?.wall_colors;
          if (savedWallColors && typeof savedWallColors === "object") {
            setWallColors(savedWallColors);
          }
          const savedWallSurfaces = (p.room_data as any)?.wall_surfaces;
          if (savedWallSurfaces && typeof savedWallSurfaces === "object") {
            setWallSurfaces(savedWallSurfaces);
          }
          const savedFloorSurfaces = (p.room_data as any)?.floor_surfaces;
          if (savedFloorSurfaces && typeof savedFloorSurfaces === "object") {
            setFloorSurfaces(savedFloorSurfaces);
          }
          const savedDoorFinishes = (p.room_data as any)?.door_finishes;
          if (savedDoorFinishes && typeof savedDoorFinishes === "object") {
            setDoorFinishes(savedDoorFinishes);
          }
          const savedHidden = (p.room_data as { hidden?: unknown } | undefined)?.hidden;
          if (savedHidden) setHidden(cleanHidden(savedHidden));
          const savedPanels = (p.room_data as { wall_panels?: Record<string, unknown> } | undefined)?.wall_panels;
          setWallPanels(Object.fromEntries(Object.entries(savedPanels ?? {})
            .map(([k, v]) => [k, cleanPanelSpec(v)] as const)
            .filter((e): e is readonly [string, PanelSpec] => !!e[1])));
          const savedKitchen = (p.room_data as any)?.kitchen as KitchenData | undefined;
          if (savedKitchen && Array.isArray(savedKitchen.runs)) {
            setKitchen({ runs: savedKitchen.runs, style: { ...DEFAULT_KITCHEN_STYLE, ...(savedKitchen.style ?? {}) }, ...(savedKitchen.production ? { production: savedKitchen.production } : {}) });
          }
          kitchenLoaded.current = true;
          setProjectReady(true);
          if (!haveStoreRooms && apiRooms.length > 0) {
            // server rooms only when the store has none — the user's freshly
            // edited names in the store always win
            setRooms(apiRooms.map(toGridRoom).filter((r: GridRoom) => r.box || r.polygon));
            setProjectRooms(apiRooms);
          }
          if (p.room_data?.building_perimeter) {
            setBuildingPerimeter(p.room_data.building_perimeter);
          }
          if (p.room_data?.walls) {
            setRfWalls(p.room_data.walls);
          }
          if (p.room_data?.openings) {
            setOpenings(p.room_data.openings);
          }
          projectHasThumb.current = !!p.thumbnail_url;
          if ((p.room_data as any)?.image_size) {
            setImageSize((p.room_data as any).image_size);
          }
          if ((p.name && p.name !== currentProject?.name) || (p.floor_plan_url && !floorPlanUrl)) {
            // hydrate store fields the stub / stale entry may lack (navbar
            // title, export filenames, walkthrough recordings all use name)
            setProject({
              ...(currentProject as any),
              id: p.id,
              name: p.name ?? currentProject?.name,
              floor_plan_url: p.floor_plan_url ?? (currentProject as any)?.floor_plan_url,
            });
          }
          // sharing state lives on the project row
          setShareEnabled(!!p.share_enabled);
          setShareToken(p.share_token ?? null);
        })
        .catch(err => console.error("Failed to load project geometry:", err))
        .finally(() => setLoadingRooms(false));
    }
  }, [mounted, currentProject?.id]);

  // Resolve floor plan URL from either field name (store uses both)
  const floorPlanUrl = currentProject?.floor_plan_url || currentProject?.floorPlanUrl || null;


  // ── Snap to surface ────────────────────────────────────────────────────────
  // Small items (a vase, a book) should rest ON tables and consoles, not sink
  // to the floor beside them. Returns the height in METRES that an item at
  // (x, z) should sit at: 0 for the floor, otherwise the top of whatever it
  // is standing on.
  const supportHeightAt = (
    x: number, z: number,
    item: { width?: number; depth?: number; mountType?: "floor" | "ceiling" | "wall"; modelId?: string },
    excludeId?: string,
  ): number => {
    // ceiling / wall mounts get their height from mountType in the scene —
    // never give them a support height or they end up above the roof
    const cat = item.modelId ? catalogById(item.modelId) : undefined;
    const mountType = item.mountType ?? cat?.mountType ?? "floor";
    if (mountType !== "floor") return 0;
    const iw = item.width ?? 0, id = item.depth ?? 0;
    if (!iw || !id) return 0;
    const itemArea = iw * id;

    // rotation-aware half extents in metres
    const half = (w: number, d: number, rot: number): [number, number] => {
      const swapped = Math.abs(Math.sin(rot)) > 0.7;
      return [(swapped ? d : w) / 200, (swapped ? w : d) / 200];
    };

    let top = 0;
    for (const o of placedFurniture) {
      if (o.id === excludeId) continue;
      const oCat = o.modelId ? catalogById(o.modelId) : undefined;
      const oMountType = o.mountType ?? oCat?.mountType ?? "floor";
      // a pendant light is not a shelf
      if (oMountType !== "floor") continue;
      const ow = o.width ?? 0, od = o.depth ?? 0, oh = o.height ?? 0;
      if (!ow || !od || !oh) continue;
      // only rest on something meaningfully larger — stops a sofa perching
      // on a nightstand, and stops two vases stacking on each other
      if (itemArea > ow * od * 0.6) continue;
      const [ohw, ohd] = half(ow, od, o.rotation ?? 0);
      // the item's centre must be over the supporting footprint
      if (Math.abs(x - o.position[0]) > ohw) continue;
      if (Math.abs(z - o.position[2]) > ohd) continue;
      const oTop = (o.position[1] ?? 0) + oh / 100;
      // ignore anything above worktop-ish height — nothing should land on a
      // wardrobe roof by accident
      if (oTop > top && oTop <= 1.6) top = oTop;
    }
    return top;
  };

  // ── Walls are solid ─────────────────────────────────────────────────────────
  // A floor item's footprint at the size it is drawn (size slider included).
  const floorFootprint = (f: Pick<PlacedFurniture, "position" | "rotation" | "width" | "depth" | "height" | "sizeScale" | "modelId" | "id" | "dims">): Footprint => {
    const cm = pieceSizeCm(f);
    return {
      x: f.position[0], z: f.position[2],
      w: cm.w / 100,
      d: cm.d / 100,
      rotation: f.rotation ?? 0, id: f.id,
    };
  };
  const isFloorItem = (f: Pick<PlacedFurniture, "mountType">) => (f.mountType ?? "floor") === "floor";

  // the walls in world space, kept current by an effect next to worldWalls()
  // below (that function is declared after these handlers)
  const placementWalls = useRef<WorldWall[]>([]);

  const wallToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noRoomToast = (msg: string) => {
    setToast(msg);
    setToastAction(null);
    if (wallToastTimer.current) clearTimeout(wallToastTimer.current);
    wallToastTimer.current = setTimeout(() => setToast(null), 3500);
  };

  /**
   * Apply a change to a floor item (rotate, resize) only if the result stays
   * out of the walls. An item that now overlaps a wall steps clear of it
   * when it can (rotating a sofa against a wall moves it off the wall just
   * enough); when there is no room, the change is refused and the item stays
   * as it was.
   */
  const changeFloorItem = (
    id: string, patch: Partial<PlacedFurniture>, refusal: string,
  ): boolean => {
    const cur = placedFurniture.find(f => f.id === id);
    if (!cur) return false;
    const next = { ...cur, ...patch } as PlacedFurniture;
    if (!isFloorItem(next)) {
      setPlacedFurniture(prev => prev.map(f => f.id === id ? { ...f, ...patch } : f));
      return true;
    }
    const clear = settleClearOfWalls(floorFootprint(next), placementWalls.current);
    if (!clear) { noRoomToast(refusal); return false; }
    setPlacedFurniture(prev => prev.map(f => f.id !== id ? f : {
      ...f, ...patch,
      position: [clear.x, f.position[1], clear.z] as [number, number, number],
    }));
    return true;
  };

  /**
   * A piece bigger than the room it is dropped in (or the whole plan) is
   * refused with a clear message — usually a listing typed in mm instead of
   * cm (client brief bug #15, lib/listings/size).
   */
  const tooBigHere = (size: { w: number; d: number }, name: string, x: number, z: number): string | null => {
    const totalW = roomDimensionsCm.width / 100, totalD = roomDimensionsCm.depth / 100;
    const polys = rooms.map(r => roomPolygonScene(r, totalW, totalD)).filter((p): p is [number, number][] => !!p);
    const here = roomAt(x, z, polys.map((poly, i) => ({ id: String(i), poly })));
    const box = here
      ? (() => { const xs = here.poly.map(p => p[0]), zs = here.poly.map(p => p[1]); return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) }; })()
      : { w: totalW, d: totalD };
    if (!(box.w > 0 && box.d > 0) || fitsInRoomBox({ w: size.w / 100, d: size.d / 100 }, box)) return null;
    const m = (v: number) => `${Math.round(v * 100) / 100} m`;
    return `${name} is ${m(size.w / 100)} × ${m(size.d / 100)} — bigger than ${here ? "this room" : "the whole plan"} (${m(box.w)} × ${m(box.d)}). Its listing size is probably wrong.`;
  };

  const addFurniture = (cat: CatalogItem, position: [number, number, number], rotation = 0) => {
    const newItem: PlacedFurniture = {
      id: `${cat.id}-${Date.now()}`,
      modelId: cat.id,
      name: cat.name,
      position,
      rotation,
      sizeScale: 1,
      color: null,
      materialPreset: null,
      // legacy fields keep older consumers happy + power the box fallback
      scale: [1, 1, 1],
      width: cat.size.w,
      depth: cat.size.d,
      height: cat.size.h,
      mountType: (cat as any).mountType,
    };
    setPlacedFurniture(prev => [...prev, newItem]);
    setSelectedFurnitureId(newItem.id);
    setRightTab("edit");
  };

  const handleDrop3D = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverCanvas(false);
    if (viewMode !== "3d") return;
    const modelId = e.dataTransfer.getData(DND_MIME) ||
                    e.dataTransfer.getData("text/plain");
    const cat = modelId ? catalogById(modelId) : undefined;
    if (!cat) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const isCeiling = (cat as any).mountType === "ceiling";

    if (isCeiling && cameraView !== "inside") {
      setToast("Chandeliers attach to the ceiling. Switch to Inside mode to see the roof!");
      setToastAction({
        label: "Switch to Inside →",
        onClick: () => {
          handleCameraView("inside");
          setToast(null);
          setToastAction(null);
        },
      });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => {
        setToast(null);
        setToastAction(null);
      }, 7000);
    }

    // client coords → NDC → raycast onto floor or ceiling plane
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    // Wall mounts (TV, art, mirror, curtains, wall lights) hang on the wall
    // under the pointer, facing into the room.
    if (cat.mountType === "wall") {
      const placed = sceneRef.current?.wallPlacementFromNdc(nx, ny, {
        w: cat.size.w, d: cat.size.d, h: cat.size.h, mountHeight: cat.mountHeight,
      });
      if (placed) {
        addFurniture(cat, placed.position, placed.rotation);
      } else {
        setToast(`Drop the ${cat.name.toLowerCase()} onto a wall to hang it.`);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 4000);
      }
      return;
    }
    const hit = sceneRef.current?.floorPointFromNdc(nx, ny, isCeiling ? "ceiling" : "floor");
    let x = hit ? hit[0] : 0, z = hit ? hit[1] : 0;
    {
      const big = tooBigHere(cat.size, cat.name, x, z);
      if (big) { noRoomToast(big); return; }
    }
    // a floor item dropped on or against a wall steps clear of it; with no
    // wall-free spot nearby it is not placed at all
    if (!isCeiling) {
      const clear = settleClearOfWalls(
        { x, z, w: cat.size.w / 100, d: cat.size.d / 100, rotation: 0 }, placementWalls.current);
      if (!clear) {
        noRoomToast(`There isn't room for the ${cat.name.toLowerCase()} there — drop it on open floor.`);
        return;
      }
      x = clear.x; z = clear.z;
    }
    const y = supportHeightAt(x, z, {
      width: cat.size.w, depth: cat.size.d, mountType: (cat as any).mountType,
    });
    const pos: [number, number, number] = [x, y, z];
    addFurniture(cat, pos);
  };

  // ── Wall painting: per-side colors, keyed "wallKey:A" | "wallKey:B" ────────
  const [wallColors, setWallColors] = useState<Record<string, string>>({});
  const [selectedWall, setSelectedWall] = useState<{ key: string; side: "A" | "B" } | null>(null);
  const [wallSurfaces, setWallSurfaces] = useState<Record<string, string>>({});
  // panelling per wall side (lib/walls/panelling), saved with the project
  const [wallPanels, setWallPanels] = useState<Record<string, PanelSpec>>({});
  const [doorFinishes, setDoorFinishes] = useState<Record<string, string>>({});
  // Kitchen builder: cabinet runs along walls (lib/kitchen). `kitchenLoaded`
  // keeps an early save from wiping a kitchen that hasn't loaded yet.
  const [kitchen, setKitchen] = useState<KitchenData>({ runs: [], style: DEFAULT_KITCHEN_STYLE });
  // The kitchen as of the last change, ahead of the re-render: quick clicks
  // in a row must each build on the unit placed by the click before.
  const kitchenNow = useRef(kitchen);
  useEffect(() => { kitchenNow.current = kitchen; }, [kitchen]);
  const kitchenLoaded = useRef(false);
  // Per-room floor finish. Keyed by room id, saved alongside the wall ones.
  const [floorSurfaces, setFloorSurfaces] = useState<Record<string, string>>({});
  const [selectedFloorRoomId, setSelectedFloorRoomId] = useState<string | null>(null);
  const [selectedDoor, setSelectedDoor] = useState<string | null>(null);
  // door keys as reported by the 3D scene — authoritative
  const [doorKeys, setDoorKeys] = useState<string[]>([]);
  const [wallTab, setWallTab] = useState<"paint" | "surface" | "panelling">("paint");
  const [surfaceCat, setSurfaceCat] = useState<SurfaceCategory | "all">("all");
  const wallKeyOf = (w: { key: string; side: "A" | "B" }) => `${w.key}:${w.side}`;

  // ── persist furniture: debounced auto-save 1.5s after the last change ──
  const furnitureLoaded = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!currentProject?.id) return;
    // skip the very first render (empty state) and the load itself;
    // wall paint alone (before any furniture) must still save
    if (!furnitureLoaded.current && placedFurniture.length === 0
        && Object.keys(wallColors).length === 0
        && Object.keys(wallSurfaces).length === 0
        && Object.keys(floorSurfaces).length === 0
        && Object.keys(doorFinishes).length === 0
        && kitchen.runs.length === 0) return;
    furnitureLoaded.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveFurniture(currentProject.id, placedFurniture as any, wallColors, wallSurfaces, doorFinishes, floorSurfaces,
        kitchenLoaded.current ? kitchen : undefined, kitchenLoaded.current ? { hidden, wallPanels } : undefined)
        .catch(err => console.error("Scene save failed:", err));
    }, 1500);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [placedFurniture, wallColors, wallSurfaces, floorSurfaces, doorFinishes, kitchen, hidden, wallPanels, currentProject?.id]);

  // ─── Canvas → Shop ─────────────────────────────────────────────────────────
  // The save above is debounced 1500ms. Navigating inside that window would
  // leave the shop reading a stale room, so flush the pending save and wait for
  // it to land before leaving the canvas.
  const [furnitureListOpen, setFurnitureListOpen] = useState(false);
  const [shopBusy, setShopBusy] = useState(false);

  const goToShop = async () => {
    if (!currentProject?.id || shopBusy) return;
    setShopBusy(true);
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    try {
      // the picture goes up alongside the room; a failed picture never
      // blocks the shop (it falls back to the 2D plan there)
      const picture = captureProjectThumb();
      await saveFurniture(
        currentProject.id,
        placedFurniture as any,
        wallColors,
        wallSurfaces,
        doorFinishes,
        floorSurfaces,
        kitchenLoaded.current ? kitchen : undefined,
        kitchenLoaded.current ? { hidden, wallPanels } : undefined,
      );
      if (picture) await Promise.race([picture, new Promise(r => setTimeout(r, 4000))]);
      router.push(`/marketplace?project=${currentProject.id}`);
    } catch (err) {
      console.error("Could not save the room before opening the shop:", err);
      setShopBusy(false);
      // TODO(NOOI-51): surface this in the panel instead of only the console
    }
  };

  // Wall snapping can re-orient an item so its back faces the wall.
  const handleFurnitureRotate = (id: string, rotation: number) => {
    setPlacedFurniture(prev => prev.map(f => f.id === id ? { ...f, rotation } : f));
  };

  const handleFurnitureMove = (id: string, position: [number, number, number]) => {
    setPlacedFurniture(prev => prev.map(f => {
      if (f.id !== id) return f;
      // Ceiling / wall mounts keep whatever the scene gave us — their height
      // comes from mountType, not from a supporting surface.
      const mt = f.mountType ?? "floor";
      if (mt !== "floor") return { ...f, position };
      // floor items re-evaluate support as they move: drag a vase onto a
      // table and it climbs; drag it off and it drops back to the floor
      const y = supportHeightAt(position[0], position[2], f, id);
      return { ...f, position: [position[0], y, position[2]] as [number, number, number] };
    }));
  };

  /**
   * Swap the selected library piece for a real product (from "Real products
   * like this"), keeping its position and angle. Refused, with a message, if
   * the real piece is too big to stand there without going into a wall.
   */
  const swapInProduct = async (product: { id: string; title: string }): Promise<boolean> => {
    if (!selectedFurnitureId) return false;
    const id = shopId(product.id);
    await ensureShopItems([id]);
    const cat = catalogById(id);
    if (!cat) { noRoomToast("This product doesn't have a 3D model yet."); return false; }
    const cur = placedFurniture.find(f => f.id === selectedFurnitureId);
    const big = cur ? tooBigHere(cat.size, product.title, cur.position[0], cur.position[2]) : null;
    if (big) { noRoomToast(big); return false; }
    return changeFloorItem(selectedFurnitureId, {
      modelId: cat.id, name: cat.name,
      width: cat.size.w, depth: cat.size.d, height: cat.size.h,
      sizeScale: 1, color: null, materialPreset: null,
    }, `${product.title} is bigger than the space here — move this piece away from the wall first.`);
  };

  const patchSelected = (patch: Partial<PlacedFurniture>) => {
    if (!selectedFurnitureId) return;
    // size and rotation change the footprint: those must not reach into a wall
    if ("sizeScale" in patch || "rotation" in patch || "dims" in patch) {
      changeFloorItem(selectedFurnitureId, patch, "sizeScale" in patch || "dims" in patch
        ? "It won't fit any bigger here — move it away from the wall first."
        : "Not enough room to turn it here — move it away from the wall first.");
      return;
    }
    setPlacedFurniture(prev =>
      prev.map(f => f.id === selectedFurnitureId ? { ...f, ...patch } : f));
  };

  // keyboard: Delete removes, R rotates the selected item
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selectedFurnitureId) return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        setPlacedFurniture(prev => prev.filter(f => f.id !== selectedFurnitureId));
        setSelectedFurnitureId(null);
      } else if (e.key.toLowerCase() === "r") {
        // wall mounts take their rotation from the wall they hang on
        const f = placedFurniture.find(p => p.id === selectedFurnitureId);
        if (f && f.mountType !== "wall") {
          changeFloorItem(f.id, { rotation: (f.rotation ?? 0) + Math.PI / 4 },
            "Not enough room to turn it here — move it away from the wall first.");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // changeFloorItem reads the current furniture and walls
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFurnitureId, placedFurniture, rfWalls]);

  // "Focus" button: the camera moves to the selected piece only when asked (bug #18)
  const [focusNonce, setFocusNonce] = useState(0);

  const handleRotate = () => {
    const f = placedFurniture.find(p => p.id === selectedFurnitureId);
    if (!f || f.mountType === "wall") return;
    changeFloorItem(f.id, { rotation: (f.rotation ?? 0) + Math.PI / 4 },
      "Not enough room to turn it here — move it away from the wall first.");
  };

  const handleDelete = () => {
    setPlacedFurniture(prev => prev.filter(f => f.id !== selectedFurnitureId));
    setSelectedFurnitureId(null);
  };

  // ── Walkthrough handlers ─────────────────────────────────────────────────
  const startWalkthrough = () => {
    setWalkthroughActive(true);
    setWalkthroughPaused(false);
    setWalkthroughProgress(0);
    setWalkthroughStatusText("Starting 360° Walkthrough…");
  };

  const stopWalkthrough = async () => {
    // Flush any active recording before ending the tour
    if (isRecording && recorderSessionRef.current) {
      setIsRecording(false);
      await stopAndDownload(
        recorderSessionRef.current,
        `${currentProject?.name ?? "nooi"}-tour.webm`,
      );
      recorderSessionRef.current = null;
    }
    setWalkthroughActive(false);
    setWalkthroughPaused(false);
    setWalkthroughProgress(0);
    setWalkthroughStatusText(null);
  };

  const togglePause = () => setWalkthroughPaused((p) => !p);

  const toggleRecording = async () => {
    // Stop + download if recording is already active
    if (isRecording && recorderSessionRef.current) {
      setIsRecording(false);
      await stopAndDownload(
        recorderSessionRef.current,
        `${currentProject?.name ?? "nooi"}-tour.webm`,
      );
      recorderSessionRef.current = null;
      return;
    }
    // Start recording — grab the underlying WebGL canvas from the scene ref
    const canvas = sceneRef.current?.getCanvasElement?.();
    if (!canvas) return;
    recorderSessionRef.current = startCanvasRecording(canvas);
    setIsRecording(true);
  };

  const selectedFurniture = placedFurniture.find(f => f.id === selectedFurnitureId);

  // Compute overall floor plan dimensions in cm from room data.
  // The total_area gives us the scale — use the largest room dimensions
  // to size the 3D scene correctly.
  // Use the actual image dimensions from Roboflow to compute the 3D scene aspect ratio.
  // This ensures walls are proportionally correct relative to the real floor plan.
  const roomDimensionsCm = (() => {
    // REAL-WORLD SCALE: derive the plan's true width from the room
    // measurements the user entered in the dimensions step. Each room with a
    // real width/length and a box gives an estimate of the full plan width
    // (room_metres / box_fraction); the median across rooms is robust to a
    // single bad entry. This "stretches" the 3D world to true proportions —
    // rooms at real size against the fixed 2.8m wall height.
    const est: number[] = [];
    const dimSources = [
      ...(currentProject?.rooms ?? []),
      ...fetchedRooms,
    ];
    for (const r of dimSources) {
      const b = (r as any).box;
      if (!b) continue;
      const wM = Number((r as any).width);
      const lM = Number((r as any).length);
      if (Number.isFinite(wM) && wM > 1 && b.width > 3) {
        est.push((wM * 100) / (b.width / 100));
      }
      if (Number.isFinite(lM) && lM > 1 && b.height > 3) {
        // length maps to plan depth; convert via image aspect to plan width
        const aspect = imageSize && imageSize.height > 0
          ? imageSize.width / imageSize.height : 1.25;
        est.push(((lM * 100) / (b.height / 100)) * aspect);
      }
    }
    const sane = est.filter(v => v > 800 && v < 6000).sort((a, b) => a - b);
    const BASE = sane.length >= 2
      ? sane[Math.floor(sane.length / 2)]   // median plan width in cm
      : 2600;                                // fallback (was 1500)
    // VISUAL_SCALE: presentation-only footprint stretch. Rooms grow 1.5x
    // relative to the fixed 2.8m wall height, which reads airier in the
    // dollhouse view. Proportions between rooms stay exact; displayed
    // measurements are untouched (they come from the data, not the scene).
    const VISUAL_SCALE = 1.5;
    const SCALED = BASE * VISUAL_SCALE;
    if (typeof window !== "undefined") {
      console.info(`[nooi3d] world width: ${(BASE / 100).toFixed(1)}m x` +
        `${VISUAL_SCALE} = ${(SCALED / 100).toFixed(1)}m ` +
        `(${sane.length >= 2 ? "from " + sane.length + " measurements" : "fallback"})`);
    }
    if (imageSize && imageSize.width > 0 && imageSize.height > 0) {
      if (imageSize.width >= imageSize.height) {
        return { width: Math.round(SCALED), depth: Math.round(SCALED * imageSize.height / imageSize.width), visualScale: VISUAL_SCALE };
      } else {
        return { width: Math.round(SCALED * imageSize.width / imageSize.height), depth: Math.round(SCALED), visualScale: VISUAL_SCALE };
      }
    }
    // Fallback: use Roboflow wall extents to estimate aspect ratio
    if (rfWalls.length > 0) {
      const maxX = Math.max(...rfWalls.map(w => Math.max(w.x1, w.x2)));
      const maxY = Math.max(...rfWalls.map(w => Math.max(w.y1, w.y2)));
      if (maxX > 0 && maxY > 0) {
        const BASE = 1500;
        return maxX >= maxY
          ? { width: BASE, depth: Math.round(BASE * maxY / maxX), visualScale: 1 }
          : { width: Math.round(BASE * maxX / maxY), depth: BASE, visualScale: 1 };
      }
    }
    // Fallback: use room data
    if (rooms.length > 0) {
      const largestWidth  = Math.max(...rooms.map((r: any) => (r.width  || 0) * 100));
      const largestLength = Math.max(...rooms.map((r: any) => (r.length || 0) * 100));
      if (largestWidth > 0 && largestLength > 0) {
        return { width: Math.max(largestWidth * 2, 400), depth: Math.max(largestLength * 2, 400), visualScale: 1 };
      }
    }
    return { width: 1500, depth: 1200, visualScale: 1 };
  })();
  // The plan's size for every % ↔ metres conversion (lib/geometry/planFrame).
  // visualScale: only the measured branch above stretches the layout.
  const planFrame = makeFrame(roomDimensionsCm.width, roomDimensionsCm.depth, roomDimensionsCm.visualScale);

  // ── Lighting ──────────────────────────────────────────────────────────────
  // Two dials rather than a fixture-by-fixture panel. The scene derives its
  // lights from what is already placed — lamps emit, openings admit daylight —
  // so the only things left to decide are how bright and how warm.
  const [lighting, setLighting] = useState<LightingSettings>(DEFAULT_LIGHTING);
  const [lightPanelOpen, setLightPanelOpen] = useState(false);
  // Ceiling heights panel, and show / hide (saved with the project)
  const [heightsOpen, setHeightsOpen] = useState(false);
  const [savingHeights, setSavingHeights] = useState(false);
  const [showHideOpen, setShowHideOpen] = useState(false);
  // Room areas + distance-to-wall lines for the selected item.
  const [showDimensions, setShowDimensions] = useState(false);
  // "Edit doors & windows" (3D): select / drag / add / resize openings
  const [editOpenings, setEditOpenings] = useState(false);
  const [addOpeningType, setAddOpeningType] = useState<OpeningType | null>(null);
  const [selectedOpening, setSelectedOpening] = useState<number | null>(null);

  // ── Rendered walkthrough (path tracing) ───────────────────────────────────
  // Not the AI render. This traces the real scene — the user's own furniture,
  // lit properly — and they can keep moving through it. Nothing is generated,
  // so nothing drifts: the sofa they placed is the sofa they see.
  const [pathTracing, setPathTracing] = useState(false);
  const [ptStats, setPtStats] = useState<PathTracerStats | null>(null);
  // The path tracer (three-gpu-pathtracer) only runs on WebGL. On WebGPU the
  // button is hidden rather than offered and then failing.
  const rendererBackend = useRendererBackend();

  // ── Camera view presets ────────────────────────────────────────────────────
  const [cameraView, setCameraView] = useState<CameraViewPreset>("default");
  const handleCameraView = (view: CameraViewPreset) => {
    setCameraView(view);
    sceneRef.current?.setCameraView(view);
  };

  // ── AI furnish: "decorate my master bedroom" → placed furniture ────────────
  const [isFurnishing, setIsFurnishing] = useState(false);
  const [assistantMsg, setAssistantMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  // "Furnish with": Nooi's library models, or real products shoppers can buy
  // (vendors' listings with a 3D model), optionally within a budget.
  const [furnishSource, setFurnishSource] = useState<"library" | "shop">("library");
  const [furnishBudget, setFurnishBudget] = useState("");
  const [shopSummary, setShopSummary] = useState<{
    items: { productId: string; variantId: string | null; title: string; vendor: string | null; price: number; image: string | null; qty: number;
      /** per-metre listings: ordered at the width placed */
      config?: import("@/lib/listings/configure").LineConfig; basePrice?: number; listing?: import("@/lib/listings/cartLine").PricedListing; listedWidth?: number }[];
    total: number; currency: string; added?: boolean;
  } | null>(null);

  const FURNISH_VERB = /(furnish|decorat|add|place|put|fill|arrange|set\s*up|style)/i;
  const FURNISH_NOUN = /(furnitur|sofa|couch|bed\b|beds\b|table|chair|desk|wardrobe|dresser|rug|lamp|shelf|room|bedroom|living|dining|kitchen|bath|balcon)/i;

  // world-space geometry for each room. IMPORTANT: polygon first — that's what
  // ThreeSceneV2 actually renders as the room floor; `box` is a legacy grid
  // rectangle that can sit elsewhere entirely. Coords: plan units are 0–100,
  // world is meters centered on the origin (same mapping as ThreeSceneV2.px/pz).
  const roomWorldRects = () => {
    const totalW = roomDimensionsCm.width / 100;
    const totalD = roomDimensionsCm.depth / 100;
    const toWorld = ([px, py]: [number, number]): [number, number] => [
      (px / 100) * totalW - totalW / 2,
      (py / 100) * totalD - totalD / 2,
    ];
    return rooms.map(r => {
      let polygon: [number, number][] | undefined;
      let corners: [number, number][] | null = null;
      if (r.polygon && r.polygon.length >= 3) {
        polygon = r.polygon.map(toWorld);
        corners = polygon;
      } else if (r.box) {
        const b = r.box;
        corners = [
          toWorld([b.left, b.top]),
          toWorld([b.left + b.width, b.top + b.height]),
        ];
      }
      if (!corners) return null;
      const xs = corners.map(c => c[0]), zs = corners.map(c => c[1]);
      const minX = Math.min(...xs), minZ = Math.min(...zs);
      return {
        id: r.id,
        name: r.name,
        rect: { x: minX, z: minZ, w: Math.max(...xs) - minX, d: Math.max(...zs) - minZ },
        polygon,   // world coords — backend rejects placements outside it
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);
  };

  const handleFurnish = async (command: string): Promise<boolean> => {
    if (!currentProject?.id) return false;
    // Real products when chosen, or when the request says so ("…from the shop",
    // "…under 8000"); a budget can be typed in the box or in the request.
    const textBudget = parseBudget(command);
    const useShop = furnishSource === "shop" || textBudget !== null || /real products|from the shop|buyable|i can buy/i.test(command);
    const budget = useShop ? (textBudget ?? (Number(furnishBudget.replace(/[^\d.]/g, "")) || undefined)) : undefined;
    const roomPayload = roomWorldRects();
    if (roomPayload.length === 0) {
      setAssistantMsg({ kind: "err", text: "I can't see any rooms yet — wait for the floor plan to load." });
      return true;
    }
    setIsFurnishing(true);
    setAssistantMsg(null);
    setShopSummary(null);
    try {
      let catalog = FURNITURE_CATALOG.map(c => ({
        id: c.id, name: c.name, category: c.category, w: c.size.w, d: c.size.d, h: c.size.h,
      } as { id: string; name: string; category: string; w: number; d: number; h: number; price?: number; vendor?: string }));
      if (useShop) {
        const products = (await listShopItems(undefined, 150))
          .filter(p => p.shop?.onSale && p.shop.inStock !== false && (p.mountType ?? "floor") === "floor");
        if (!products.length) throw new Error("There are no real products with a 3D model in the shop yet — try the Nooi library instead.");
        catalog = products.map(p => ({
          id: p.id, name: p.name, category: p.category, w: p.size.w, d: p.size.d, h: p.size.h,
          price: p.shop!.price, vendor: p.shop!.vendor ?? undefined,
        }));
      }
      const data = await aiFurnish(currentProject.id, {
        command,
        rooms: roomPayload,
        catalog,
        ...(useShop ? { budget, currency: DEFAULT_CURRENCY } : {}),
        existing: placedFurniture.map(f => ({
          name: f.name, x: f.position[0], z: f.position[2],
        })),
      });
      const stamp = Date.now();
      const newItems: PlacedFurniture[] = [];

      // NOOI-16: the model reasons about a room as a rectangle and tends to
      // leave beds and wardrobes floating near the middle. Pull anything that
      // belongs against a wall onto the nearest one, then settle overlaps —
      // furniture marooned mid-room is the clearest sign a machine placed it.
      const walls = worldWalls();
      const targetRoom = roomPayload.find(r => r.id === data.targetRoomId);
      const roomPoly: Poly | null = targetRoom?.polygon ?? (targetRoom ? [
        [targetRoom.rect.x, targetRoom.rect.z],
        [targetRoom.rect.x + targetRoom.rect.w, targetRoom.rect.z],
        [targetRoom.rect.x + targetRoom.rect.w, targetRoom.rect.z + targetRoom.rect.d],
        [targetRoom.rect.x, targetRoom.rect.z + targetRoom.rect.d],
      ] as Poly : null);

      // Furniture already on the floor is in the way of the new pieces.
      const existing: Footprint[] = placedFurniture
        .filter(f => (f.mountType ?? "floor") === "floor")
        .map(f => {
          const cm = pieceSizeCm(f, undefined, { w: 0, d: 0, h: 0 });
          return { x: f.position[0], z: f.position[2], w: cm.w / 100, d: cm.d / 100, rotation: f.rotation ?? 0, id: f.id };
        })
        .filter(f => f.w > 0 && f.d > 0);

      // Doors, in world metres (same projection the 3D scene uses), so nothing
      // is put where a door opens.
      const totalW = roomDimensionsCm.width / 100, totalD = roomDimensionsCm.depth / 100;
      const doors = openings
        .filter(op => op.type === "door")
        .map(op => ({
          x: (op.x / 10 / 100) * totalW - totalW / 2,
          z: (op.y / 10 / 100) * totalD - totalD / 2,
          halfWidth: ((op.width / 1000) * Math.max(totalW, totalD)) / 2,
        }));

      // The AI chose the pieces and suggested spots; the layout planner puts
      // each one somewhere that makes sense — bed headboard to a wall,
      // nightstands beside it, wardrobes backed to walls, rug under the bed,
      // nothing in a wall, outside the room, overlapping, or in a doorway.
      const chosen = data.placements
        .map((p, i) => ({ p, i, cat: catalogById(p.modelId) }))
        .filter((c): c is { p: typeof c.p; i: number; cat: CatalogItem } => Boolean(c.cat))
        // ceiling and wall-hung pieces are placed by their own rules, not here
        .filter(c => (c.cat.mountType ?? "floor") === "floor");

      const layout = roomPoly
        ? planRoomLayout({
            room: roomPoly,
            walls,
            doors,
            existing,
            items: chosen.map(({ p, i, cat }) => ({
              key: `${cat.id}-${stamp}-${i}`,
              name: cat.name,
              typeId: cat.typeId,
              w: cat.size.w / 100, d: cat.size.d / 100, h: cat.size.h / 100,
              hint: { x: p.x, z: p.z, rotation: (p.rotation * Math.PI) / 180 },
            })),
          })
        : { placed: [], dropped: [] };

      for (const spot of layout.placed) {
        const c = chosen.find(x => `${x.cat.id}-${stamp}-${x.i}` === spot.key)!;
        const cat = c.cat;
        newItems.push({
          id: spot.key,
          modelId: cat.id,
          name: cat.name,
          // lift small items onto any surface they land on, same as a drop
          position: [spot.x, supportHeightAt(spot.x, spot.z, {
            width: cat.size.w, depth: cat.size.d, mountType: cat.mountType,
          }), spot.z],
          rotation: spot.rotation,
          sizeScale: 1,
          color: null,
          materialPreset: null,
          scale: [1, 1, 1],
          width: cat.size.w,
          depth: cat.size.d,
          height: cat.size.h,
          mountType: cat.mountType,
        });
      }
      const skipped = layout.dropped.length + (data.dropped_for_budget ?? 0);

      // Real products: what it costs and a one-click "add all to cart".
      if (useShop) {
        const lines = new Map<string, NonNullable<typeof shopSummary>["items"][number]>();
        for (const it of newItems) {
          const icat = it.modelId ? catalogById(it.modelId) : undefined;
          const shop = icat?.shop;
          if (!shop || !icat) continue;
          // per-metre listings are priced at the width they're drawn
          const pc = shopPiecePrice(shop, icat.size.w, pieceSizeCm(it, icat).w);
          const lineId = `${shop.productId}|${pc.widthCm ?? ""}`;
          const prev = lines.get(lineId);
          if (prev) prev.qty += 1;
          else lines.set(lineId, {
            productId: shop.productId, variantId: shop.variantId ?? null, title: it.name,
            vendor: shop.vendor, price: pc.unitPrice, image: shop.image ?? null, qty: 1,
            config: pc.config, basePrice: shop.price, listing: shopListing(shop), listedWidth: icat.size.w,
          });
        }
        const items = [...lines.values()];
        setShopSummary({
          items,
          total: Number(items.reduce((n, i) => n + i.price * i.qty, 0).toFixed(2)),
          currency: data.currency || DEFAULT_CURRENCY,
        });
      }
      if (newItems.length === 0) throw new Error("No furniture could be placed — try rephrasing.");
      setPlacedFurniture(prev => [...prev, ...newItems]);
      if (viewMode !== "3d") setViewMode("3d");
      setAssistantMsg({
        kind: "ok",
        text: `${data.message} (${newItems.length} item${newItems.length !== 1 ? "s" : ""} in ${data.targetRoomName}${skipped ? `; ${skipped} ${data.dropped_for_budget ? "left out to fit the room and budget" : "didn't fit and were left out"}` : ""} — drag any of them to adjust.)`,
      });
    } catch (err: any) {
      setAssistantMsg({ kind: "err", text: err?.message || "Couldn't place furniture — please try again." });
    } finally {
      setIsFurnishing(false);
    }
    return true;
  };

  // ── Render Engine: live 3D scene → Replicate → photorealistic image ────────
  // Downscale + JPEG-compress the WebGL capture before shipping — a raw PNG of
  // a large canvas can exceed the request size limit as base64.
  const downscaleDataUrl = (dataUrl: string, maxW: number): Promise<string> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d");
        if (!ctx) { reject(new Error("no 2d context")); return; }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => reject(new Error("capture decode failed"));
      img.src = dataUrl;
    });

  // The scene emits depth already oriented for ControlNet (near = white), so
  // this only downscales. It also sanity-checks contrast: a flat map means the
  // capture failed, and sending it would silently degrade the render to plain
  // text-to-image. Better to fall back to the colour pipeline than pretend.
  const prepareDepth = (dataUrl: string, maxW: number): Promise<string | null> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d");
        if (!ctx) { reject(new Error("no 2d context")); return; }
        ctx.drawImage(img, 0, 0, c.width, c.height);

        // contrast check on a sparse sample
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        let min = 255, max = 0;
        for (let i = 0; i < px.length; i += 4 * 97) {
          const v = px[i];
          if (v < min) min = v;
          if (v > max) max = v;
        }
        if (max - min < 25) {
          console.warn("[render] depth map has no contrast — using colour pipeline");
          resolve(null);
          return;
        }
        resolve(c.toDataURL("image/jpeg", 0.92));
      };
      img.onerror = () => reject(new Error("depth decode failed"));
      img.src = dataUrl;
    });

  const handleSceneRender = async (command: string): Promise<boolean> => {
    if (!currentProject?.id) return false;
    if (isGeneratingRender) return true;
    // WYSIWYG: render exactly what the user has framed in the 3D view.
    // No live scene (2D mode) → return false → legacy text-only render runs.
    const shot = viewMode === "3d" ? sceneRef.current?.captureImage() : null;
    if (!shot) return false;
    // Depth is captured too; the backend chooses which pipeline to use
    // (RENDER_MODE env var), so switching back is a config change, not a deploy.
    const depthShot = viewMode === "3d" ? sceneRef.current?.captureDepthMap() : null;
    setIsGeneratingRender(true);
    setRenderError(null);
    setAssistantMsg(null);
    try {
      const sceneJpeg = await downscaleDataUrl(shot, 1280);
      let depthJpeg: string | undefined;
      if (depthShot) {
        try { depthJpeg = (await prepareDepth(depthShot, 1280)) ?? undefined; }
        catch { /* depth is optional — colour pipeline still works */ }
      }
      // Tell the server what is actually in the room.
      //
      // The negative prompt alone ("do not change the furniture") was losing
      // the battle — a grey sectional was coming back as a brown leather
      // armchair. Naming what IS there gives the model something to preserve.
      //
      // Only what the camera can plausibly see: every item in the project
      // would describe rooms that are not in frame and dilute the instruction.
      // Ceiling mounts are included only in Inside mode, matching what the
      // scene actually renders.
      const visibleFurniture = placedFurniture
        .filter(f => {
          const cat = f.modelId ? catalogById(f.modelId) : undefined;
          const mount = f.mountType ?? cat?.mountType ?? "floor";
          return mount !== "ceiling" || cameraView === "inside";
        })
        .slice(0, 24)
        .map(f => {
          const cat = f.modelId ? catalogById(f.modelId) : undefined;
          const preset = f.materialPreset
            ? MATERIAL_PRESETS.find(m => m.id === f.materialPreset)
            : undefined;
          return {
            name: f.name || cat?.name || "furniture",
            // The user's override wins; the catalogue colour is the fallback,
            // since that is what the scene is actually showing.
            ...(f.color || cat?.color ? { color: f.color || cat?.color } : {}),
            ...(preset?.name ? { material: preset.name } : {}),
          };
        });

      const data = await renderScene(
        currentProject.id, command, sceneJpeg, depthJpeg, visibleFurniture,
      );
      setGeneratedImageUrl(data.image_url);
      setRenders(prev => [{ url: data.image_url, source: sceneJpeg, at: Date.now() }, ...prev]);
      setCompareMode(false);
      setViewerUrl(data.image_url);   // big reveal
    } catch (err: any) {
      setRenderError(err?.message || "Render failed — please try again.");
    } finally {
      setIsGeneratingRender(false);
    }
    return true;
  };

  // Walls in world space. This MUST be the same projection the 3D scene
  // draws, or furniture snaps to walls that are not where the user sees them:
  // the old copy here skipped the renderer's thickness clamp, skipped its
  // half-thickness end extension, kept skewed segments the renderer flattens,
  // and reissued ids as `wi${i}` even for walls that carried their own.
  const worldWalls = (): WorldWall[] =>
    planWallsToWorld(rfWalls, roomDimensionsCm.width / 100, roomDimensionsCm.depth / 100);
  useEffect(() => { placementWalls.current = worldWalls(); });

  // ── "Place in my room" from a product page (?place=<productId>) ───────────
  // Once the project has loaded, the product is added in the middle of the
  // largest room (stepping clear of walls), or refused with the reason.
  const placeHandled = useRef(false);
  useEffect(() => {
    if (!projectReady || placeHandled.current || rooms.length === 0) return;
    const q = new URLSearchParams(window.location.search);
    const productId = q.get("place");
    if (!productId) return;
    placeHandled.current = true;
    q.delete("place");
    window.history.replaceState(null, "", `${window.location.pathname}${q.toString() ? `?${q}` : ""}`);
    (async () => {
      const id = shopId(productId);
      await ensureShopItems([id]);
      const cat = catalogById(id);
      if (!cat) { noRoomToast("This product can't be placed yet — it has no size or 3D model."); return; }
      const totalW = roomDimensionsCm.width / 100, totalD = roomDimensionsCm.depth / 100;
      const polys = rooms.map(r => roomPolygonScene(r, totalW, totalD)).filter((p): p is [number, number][] => !!p);
      const area = (p: [number, number][]) => Math.abs(p.reduce((a, [x, z], i) => { const [x2, z2] = p[(i + 1) % p.length]; return a + x * z2 - x2 * z; }, 0)) / 2;
      const biggest = [...polys].sort((a, b) => area(b) - area(a))[0];
      let x = 0, z = 0;
      if (biggest) { x = biggest.reduce((a, p) => a + p[0], 0) / biggest.length; z = biggest.reduce((a, p) => a + p[1], 0) / biggest.length; }
      const big = tooBigHere(cat.size, cat.name, x, z);
      if (big) { noRoomToast(big); return; }
      const clear = settleClearOfWalls({ x, z, w: cat.size.w / 100, d: cat.size.d / 100, rotation: 0 }, placementWalls.current);
      if (!clear) { noRoomToast(`There isn't open floor for the ${cat.name.toLowerCase()} — clear some space and add it from "From the shop".`); return; }
      const y = supportHeightAt(clear.x, clear.z, { width: cat.size.w, depth: cat.size.d, mountType: cat.mountType });
      addFurniture(cat, [clear.x, y, clear.z]);
      noRoomToast(`Added ${cat.name}. Drag it where you want it.`);
    })();
    // runs once, when the project is ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectReady, rooms.length]);

  // ── Array: repeat the selected piece ──────────────────────────────────────
  // In a row, a grid, or round a table (lib/placement/array). The spots are
  // previewed in 3D — green fits, red hits a wall / furniture / leaves the
  // rooms — and Apply adds the ones that fit as ordinary pieces, in one undo
  // step. The panel belongs to the piece it was opened on: selecting another
  // piece closes it.
  const [arrayItemId, setArrayItemId] = useState<string | null>(null);
  const [arrayCfg, setArrayCfg] = useState<ArrayConfig>(DEFAULT_ARRAY);
  const arraySource = arrayItemId && arrayItemId === selectedFurnitureId
    ? placedFurniture.find(f => f.id === arrayItemId) : undefined;
  const ARRAY_TABLES = new Set(["dining-table", "coffee-table", "outdoor-table", "side-table", "kitchen-island", "patio-set"]);
  const arrayTables = arraySource
    ? placedFurniture.filter(f => f.id !== arraySource.id && isFloorItem(f)
        && (ARRAY_TABLES.has(catalogById(f.modelId ?? "")?.typeId ?? "") || /table|island/i.test(f.name)))
    : [];

  const arrayPlan = (() => {
    if (!arraySource) return null;
    const src = floorFootprint(arraySource);
    const cfg = arrayCfg;
    let spots: Spot[] = [];
    let table: PlacedFurniture | undefined;
    if (cfg.mode === "row") spots = rowSpots(src, cfg.count, cfg.gapCm / 100, cfg.dir);
    else if (cfg.mode === "grid") spots = gridSpots(src, cfg.rows, cfg.cols, cfg.gapXCm / 100, cfg.gapZCm / 100);
    else {
      // the chosen table, else the nearest one
      table = arrayTables.find(t => t.id === cfg.tableId)
        ?? [...arrayTables].sort((a, b) =>
          Math.hypot(a.position[0] - src.x, a.position[2] - src.z) - Math.hypot(b.position[0] - src.x, b.position[2] - src.z))[0];
      if (table) {
        const tf = floorFootprint(table);
        const tcat = catalogById(table.modelId ?? "");
        const round = /round|circular/i.test(`${table.name} ${tcat?.name ?? ""} ${(tcat?.tags ?? []).join(" ")}`)
          || Math.abs(tf.w - tf.d) / Math.max(tf.w, tf.d) < 0.08;
        spots = aroundSpots(tf, src, cfg.seats, round);
      }
    }
    const walls = worldWalls();
    const totalW = roomDimensionsCm.width / 100, totalD = roomDimensionsCm.depth / 100;
    const polys = rooms.map(r => roomPolygonScene(r, totalW, totalD)).filter((p): p is [number, number][] => !!p);
    // in the way: other floor pieces, except this one, the table it is
    // being seated at, and things lying flat (rugs)
    const others = placedFurniture
      .filter(f => isFloorItem(f) && f.id !== arraySource.id && f.id !== table?.id && pieceSizeCm(f).h >= 5)
      .map(floorFootprint);
    const results = spots.map(sp => ({
      ...sp,
      problem: spotProblem({ x: sp.x, z: sp.z, w: src.w, d: src.d, rotation: sp.rotation }, walls, others, polys),
    }));
    return { src, results, table };
  })();

  const arrayGhosts = arrayPlan?.results.map(r => ({
    x: r.x, z: r.z, rotation: r.rotation, w: arrayPlan.src.w, d: arrayPlan.src.d,
    h: arraySource ? pieceSizeCm(arraySource).h / 100 : 0.8, ok: !r.problem,
  })) ?? null;

  const applyArray = () => {
    if (!arraySource || !arrayPlan) return;
    const fits = arrayPlan.results.filter(r => !r.problem);
    if (!fits.length) return;
    const stamp = crypto.randomUUID().slice(0, 8);
    const base = arraySource.id.replace(/~a\d+-[0-9a-f]+$/, "");
    // round a table the piece itself takes the first seat
    const [moveTo, ...rest] = arrayCfg.mode === "around" ? fits : [null, ...fits];
    const copies: PlacedFurniture[] = rest.map((r, i) => ({
      ...arraySource!,
      id: `${base}~a${i}-${stamp}`,
      position: [r!.x, arraySource!.position[1], r!.z] as [number, number, number],
      rotation: r!.rotation,
    }));
    setPlacedFurniture(prev => [
      ...prev.map(f => f.id === arraySource.id && moveTo
        ? { ...f, position: [moveTo.x, f.position[1], moveTo.z] as [number, number, number], rotation: moveTo.rotation }
        : f),
      ...copies,
    ]);
    const skipped = arrayPlan.results.length - fits.length;
    noRoomToast(`Added ${copies.length} ${arraySource.name.toLowerCase()}${copies.length === 1 ? "" : "s"}`
      + (skipped ? ` · ${skipped} didn't fit and were skipped` : "") + ". Undo removes them all.");
    setArrayItemId(null);
  };

  // ── NOOI-10: wall editing ─────────────────────────────────────────────────
  // Detected walls are an estimate. Editing them changes the shell everything
  // else depends on — 3D geometry, snapping, room bounds — so openings are
  // carried along with their wall and the layout re-validation pass (NOOI-19)
  // settles furniture afterwards.
  const [editWalls, setEditWalls] = useState(false);
  const [selectedWallIndex, setSelectedWallIndex] = useState<number | null>(null);
  const [savingWalls, setSavingWalls] = useState(false);

  /** Where an opening sits along its wall, 0–1 from (x1,y1) to (x2,y2). */
  const openingT = (op: { x: number; y: number }, w: typeof rfWalls[number]) => {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const len2 = dx * dx + dy * dy || 1e-9;
    return Math.max(0, Math.min(1, ((op.x - w.x1) * dx + (op.y - w.y1) * dy) / len2));
  };

  /**
   * Carry room boundaries with a moved wall.
   *
   * Room polygons trace the wall lines, so moving a wall without them leaves
   * floors and walls diverging. Each vertex sitting on the wall keeps its
   * position ALONG the wall and its perpendicular offset, with the offset
   * rotated by however much the wall turned — so dragging one endpoint swings
   * the boundary correctly rather than just sliding it.
   */
  const VERTEX_ON_WALL = 2.0;   // plan units (0–100); walls are ~1.2 thick

  const dragRoomsWithWall = (
    before: typeof rfWalls[number], after: typeof rfWalls[number],
  ) => {
    const bdx = before.x2 - before.x1, bdy = before.y2 - before.y1;
    const blen2 = bdx * bdx + bdy * bdy;
    if (blen2 < 1e-9) return;

    const angBefore = Math.atan2(bdy, bdx);
    const angAfter = Math.atan2(after.y2 - after.y1, after.x2 - after.x1);
    const dAng = angAfter - angBefore;
    const cos = Math.cos(dAng), sin = Math.sin(dAng);

    const moveVertex = ([vx, vy]: [number, number]): [number, number] => {
      let t = ((vx - before.x1) * bdx + (vy - before.y1) * bdy) / blen2;
      if (t < -0.05 || t > 1.05) return [vx, vy];      // beyond the segment
      t = Math.max(0, Math.min(1, t));
      const cxp = before.x1 + bdx * t, cyp = before.y1 + bdy * t;
      const px = vx - cxp, py = vy - cyp;
      if (Math.hypot(px, py) > VERTEX_ON_WALL) return [vx, vy];   // not on it

      return [
        after.x1 + (after.x2 - after.x1) * t + (px * cos - py * sin),
        after.y1 + (after.y2 - after.y1) * t + (px * sin + py * cos),
      ];
    };

    setRooms(prev => prev.map(r => {
      if (!r.polygon || r.polygon.length < 3) return r;
      const poly = r.polygon.map(moveVertex);
      const changed = poly.some((p, i) =>
        Math.abs(p[0] - r.polygon![i][0]) > 1e-6 ||
        Math.abs(p[1] - r.polygon![i][1]) > 1e-6);
      if (!changed) return r;

      // keep the box fallback in step with the polygon
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      const left = Math.min(...xs), top = Math.min(...ys);
      return {
        ...r,
        polygon: poly,
        box: { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top },
      };
    }));
  };

  /**
   * The wall position the last onWallChange emitted, per index.
   *
   * dragRoomsWithWall applies a DELTA, so it needs the wall's previous pose.
   * Reading that from React state is not safe inside a drag: pointermove is a
   * continuous event, React may batch several into one render, and a stale
   * baseline makes the delta too large — room polygons then slide further than
   * the wall they are supposed to be following. This ref is written
   * synchronously on every emit, so the baseline is always the real one.
   */
  const wallBaseline = useRef<Map<number, typeof rfWalls[number]>>(new Map());

  const handleWallChange = (
    index: number,
    wall: typeof rfWalls[number],
    opts?: { dragRooms?: boolean },
  ) => {
    const before = wallBaseline.current.get(index) ?? rfWalls[index];
    if (!before) return;
    wallBaseline.current.set(index, wall);

    // NOTE: these used to run INSIDE the setRfWalls updater. Updaters must be
    // pure — React invokes them during render and re-invokes them freely, so
    // openings and room polygons were being moved more than once per drag
    // frame while the wall itself moved once.

    // move this wall's openings with it, preserving how far along they sat.
    // Openings are stored in ‰ of the plan, walls in % — convert both ways.
    setOpenings(ops => ops.map(op => {
      const p = { x: op.x / 10, y: op.y / 10 };
      const onWall = op.wall_id
        ? op.wall_id === `w${index}`
        : Math.abs((p.x - before.x1) * (before.y2 - before.y1)
                 - (p.y - before.y1) * (before.x2 - before.x1))
            / (Math.hypot(before.x2 - before.x1, before.y2 - before.y1) || 1e-9) <= 1.5;
      if (!onWall) return op;
      const t = openingT(p, before);
      return { ...op, x: (wall.x1 + (wall.x2 - wall.x1) * t) * 10,
                      y: (wall.y1 + (wall.y2 - wall.y1) * t) * 10 };
    }));
    // Only the wall the user actually grabbed drags the room boundary. Walls
    // that moved to stay welded at a corner must not drag it too: a vertex
    // sitting on that corner is within reach of both walls and would be moved
    // twice in one frame, sliding the room clear of the shell.
    if (opts?.dragRooms !== false) dragRoomsWithWall(before, wall);

    setRfWalls(prev => {
      const next = [...prev];
      next[index] = wall;
      return next;
    });
  };

  /**
   * Persist walls + rooms together.
   *
   * The overrides exist because add / delete used to fire
   * `setTimeout(commitWalls, 0)`, and that closure captured the CURRENT
   * render's rfWalls — i.e. the array from before the add or delete. The new
   * wall was never saved, and reappeared missing on reload.
   */
  const commitWalls = async (
    wallsOverride?: typeof rfWalls,
    openingsOverride?: typeof openings,
  ) => {
    wallBaseline.current.clear();
    if (!currentProject?.id) return;
    setSavingWalls(true);
    try {
      // rooms moved with the wall, so both have to be persisted together —
      // saving one without the other leaves the plan inconsistent on reload
      await saveWalls(currentProject.id, (wallsOverride ?? rfWalls) as any,
                      openingsOverride ?? openings);
      await saveRooms(currentProject.id, rooms as any);
    } catch (err) {
      console.error("Failed to save walls:", err);
    } finally {
      setSavingWalls(false);
    }
  };

  // ── Wall editing from the 3D view ──────────────────────────────────────────
  // Same rules as the 2D editor (lib/walls/wallEdit). A drag outlives the
  // render it started in, so the handlers read walls and the save function
  // through refs that every render refreshes; and the save runs one tick after
  // the drag ends, once React has rendered the last move — saving straight
  // from the pointerup handler would persist the walls from a frame earlier.
  const rfWallsRef = useRef(rfWalls);
  const commitWallsRef = useRef(commitWalls);
  // a drag reads the latest walls and commit through these
  useEffect(() => { rfWallsRef.current = rfWalls; commitWallsRef.current = commitWalls; });
  const wallSession = useRef<WallSession | null>(null);

  const applyWallChanges = (changes: ReturnType<typeof applySession>) => {
    for (const c of changes) handleWallChange(c.index, c.wall as typeof rfWalls[number], c.opts);
  };
  const commitWallsSoon = () => setTimeout(() => { void commitWallsRef.current(); }, 0);

  const handleWallHandleDrag = (e: WallHandleDragEvent) => {
    if (e.phase === "start") {
      wallSession.current = e.handle === "body"
        ? beginBodyDrag(rfWallsRef.current, planFrame, e.index, e.x, e.z)
        : beginEndDrag(rfWallsRef.current, planFrame, e.index, e.handle);
      return;
    }
    const s = wallSession.current;
    if (!s) return;
    if (e.phase === "move") {
      applyWallChanges(applySession(rfWallsRef.current, planFrame, s, e.x, e.z, true));
      return;
    }
    wallSession.current = null;
    commitWallsSoon();
  };

  // The selected wall's size for the panel: real length (the scene layout
  // is stretched, the user's measurements are not) and the thickness the
  // renderer actually draws. Conversions live in lib/geometry/planFrame.
  const selectedWallIdx = selectedWall
    ? rfWalls.findIndex((w, i) => ((w as { id?: string }).id ?? `wi${i}`) === selectedWall.key)
    : -1;
  const selectedWallSize = (() => {
    if (selectedWallIdx < 0 || !rfWalls[selectedWallIdx]) return null;
    const size = wallSize(rfWalls, planFrame, selectedWallIdx);
    return {
      lengthCm: size.lengthRealM * 100,
      thicknessCm: Math.max(WALL_T_MIN, Math.min(WALL_T_MAX, size.thicknessM)) * 100,
    };
  })();

  const setSelectedWallLength = (cm: number) => {
    if (selectedWallIdx < 0) return;
    applyWallChanges(setWallLength(rfWalls, planFrame, selectedWallIdx, cm / 100, 1));
    wallBaseline.current.clear();
    commitWallsSoon();
  };
  const setSelectedWallThickness = (cm: number) => {
    if (selectedWallIdx < 0) return;
    const c = setWallThickness(rfWalls, planFrame, selectedWallIdx, cm / 100);
    handleWallChange(c.index, c.wall);
    wallBaseline.current.clear();
    commitWallsSoon();
  };

  const handleWallAdd = (wall: typeof rfWalls[number]) => {
    const next = [...rfWalls, { ...wall, id: `wu${Date.now()}` } as any];
    setRfWalls(next);
    setSelectedWallIndex(next.length - 1);
    void commitWalls(next);
  };

  const handleWallDelete = (index: number) => {
    const w = rfWalls[index];
    if (!w) return;
    // drop the openings that lived in it — a door with no wall is nonsense —
    // and renumber the rest's wall_id, which indexes the walls array
    const nextOpenings = openingsAfterWallDelete(openings, rfWalls, index, openingPlanSize);
    setSelectedOpening(null);
    const nextWalls = rfWalls.filter((_, i) => i !== index);
    setOpenings(nextOpenings);
    setRfWalls(nextWalls);
    setSelectedWallIndex(null);
    void commitWalls(nextWalls, nextOpenings);
  };

  // ── Doors & windows editing (3D) ──────────────────────────────────────────
  // Geometry rules live in lib/walls/openings; the scene does the picking and
  // dragging and hands back the new openings. Saved with the walls, like any
  // other wall edit. Door finishes are stored by opening key, so a door that
  // moves takes its finish along. Undo / redo cover these edits while the
  // mode is on (they are separate from the furniture history).
  const openingPlanSize = { totalW: roomDimensionsCm.width / 100, totalD: roomDimensionsCm.depth / 100 };
  type OpeningSnap = { openings: PlanOpening[]; doorFinishes: Record<string, string> };
  const openingUndo = useRef<OpeningSnap[]>([]);
  const openingRedo = useRef<OpeningSnap[]>([]);
  /** state before the current drag, recorded on its first move */
  const openingGesture = useRef<OpeningSnap | null>(null);
  // re-render for the undo / redo buttons (the stacks live in refs)
  const [, setOpeningTick] = useState(0);
  /** the openings as last set here — a drag can fire several moves per render */
  const openingsRef = useRef(openings);
  useEffect(() => { openingsRef.current = openings; }, [openings]);

  const remapFinish = (before: PlanOpening | undefined, after: PlanOpening | undefined) => {
    if (!before) return;
    const from = openingKey(before);
    const to = after ? openingKey(after) : null;
    if (from === to) return;
    setDoorFinishes(prev => {
      if (!(from in prev)) return prev;
      const next = { ...prev };
      const fin = next[from];
      delete next[from];
      if (to && after?.type === "door") next[to] = fin;
      return next;
    });
  };

  const pushOpeningHistory = (snap: OpeningSnap) => {
    openingUndo.current.push(snap);
    if (openingUndo.current.length > 50) openingUndo.current.shift();
    openingRedo.current = [];
    setOpeningTick(t => t + 1);
  };

  /** Apply an edit. "move" = live drag frame (no save), "end" = save. */
  const changeOpenings = (next: PlanOpening[], phase: "move" | "end", index: number, removed = false) => {
    const prev = openingsRef.current;
    if (phase === "move" && !openingGesture.current) {
      openingGesture.current = { openings: prev, doorFinishes };
    }
    // the edited opening's finish follows it (or goes, if it is no longer a door)
    if (index < prev.length) remapFinish(prev[index], removed ? undefined : next[index]);
    openingsRef.current = next;
    setOpenings(next);
    if (phase === "end") {
      pushOpeningHistory(openingGesture.current ?? { openings: prev, doorFinishes });
      openingGesture.current = null;
      void commitWalls(undefined, next);
    }
  };

  const sceneOpeningEdit = editOpenings ? {
    addType: addOpeningType,
    selected: selectedOpening,
    onSelect: setSelectedOpening,
    onChange: (next: PlanOpening[], phase: "move" | "end", index: number) => {
      const added = next.length > openingsRef.current.length;
      changeOpenings(next, phase, index);
      if (added) { setAddOpeningType(null); setSelectedOpening(index); }
    },
    onNoRoom: () => noRoomToast(`No room for a ${addOpeningType ?? "door"} there — try a longer stretch of wall.`),
  } : null;

  const selectedOpeningInfo = (() => {
    const op = selectedOpening !== null ? openings[selectedOpening] : undefined;
    if (!op) return null;
    const { half } = openingSpan(op, openingPlanSize);
    return { op, widthCm: Math.round((half * 2) / (roomDimensionsCm.visualScale || 1) * 100) };
  })();

  /** Change the selected opening's width (real cm) or type, keeping its spot if it fits. */
  const updateSelectedOpening = (patch: { widthCm?: number; type?: OpeningType; style?: WindowStyle; frame?: FrameFinish }) => {
    const i = selectedOpening;
    const op = i !== null ? openings[i] : undefined;
    if (i === null || !op) return;
    // style / frame only: nothing moves
    if (patch.widthCm === undefined && patch.type === undefined) {
      changeOpenings(openings.map((o, k) => (k === i ? { ...o, ...patch } : o)), "end", i);
      return;
    }
    const wi = wallIndexOf(op, rfWalls, openingPlanSize);
    if (wi < 0) return;
    const { centre, half } = openingSpan(op, openingPlanSize);
    const vs = roomDimensionsCm.visualScale || 1;
    const widthM = patch.widthCm !== undefined
      ? Math.max(40, Math.min(600, patch.widthCm)) / 100 * vs
      : half * 2;
    const placed = placeOpening({
      openings, walls: rfWalls, size: openingPlanSize, wallIndex: wi,
      centre, widthM, type: patch.type ?? op.type, skip: i,
    });
    if (!placed) { noRoomToast("It doesn't fit there at that width."); return; }
    changeOpenings(openings.map((o, k) => (k === i ? placed : o)), "end", i);
  };

  const deleteSelectedOpening = () => {
    const i = selectedOpening;
    if (i === null || !openings[i]) return;
    changeOpenings(openings.filter((_, k) => k !== i), "end", i, true);
    setSelectedOpening(null);
  };

  const undoOpenings = (redo = false) => {
    const from = redo ? openingRedo.current : openingUndo.current;
    const to = redo ? openingUndo.current : openingRedo.current;
    const snap = from.pop();
    if (!snap) return;
    to.push({ openings, doorFinishes });
    openingsRef.current = snap.openings;
    setOpenings(snap.openings);
    setDoorFinishes(snap.doorFinishes);
    setSelectedOpening(null);
    setOpeningTick(t => t + 1);
    void commitWalls(undefined, snap.openings);
  };

  // ── Kitchen builder (3D) ──────────────────────────────────────────────────
  // Pick a unit, click a wall: units join into runs with one countertop and
  // plinth; select a unit to resize, replace, move or delete it. Rules live
  // in lib/kitchen/model; drawing in components/KitchenLayer.
  const [kitchenEdit, setKitchenEdit] = useState(false);
  const [kitchenAdd, setKitchenAdd] = useState<ModuleKind | null>(null);
  const [kitchenSel, setKitchenSel] = useState<KitchenSelection | null>(null);
  const kitchenCtx = { walls: rfWalls as (typeof rfWalls[number] & { id?: string })[], size: openingPlanSize, openings };

  const toggleKitchen = () => {
    setKitchenEdit(on => !on);
    setKitchenAdd(null);
    setKitchenSel(null);
    setEditOpenings(false);
    setSelectedFurnitureId(null);
    setSelectedWall(null);
    setSelectedDoor(null);
    setSelectedFloorRoomId(null);
  };

  const kitchenAddAt = (wallIndex: number, side: 1 | -1, along: number) => {
    if (!kitchenAdd) return;
    const cur = kitchenNow.current;
    const res = addModuleAt({ data: cur, kind: kitchenAdd, ...kitchenCtx, wallIndex, side, along });
    if ("error" in res) { noRoomToast(res.error); return; }
    kitchenNow.current = { ...cur, runs: res.runs };
    setKitchen(k => ({ ...k, runs: res.runs }));
    setKitchenSel({ runId: res.runId, index: res.index });
  };

  /** Change the selected unit's run; refuses (with a toast) what doesn't fit. */
  const editKitchenRun = (fn: (r: KitchenRun, i: number, dir: 1 | -1) => KitchenRun | null, nextIndex?: (i: number) => number | null) => {
    if (!kitchenSel) return;
    const run = kitchen.runs.find(r => r.id === kitchenSel.runId);
    const f = run ? frameOf(run, kitchenCtx.walls, openingPlanSize) : null;
    if (!run || !f) return;
    const res = changeRun(kitchen, run.id, r => fn(r, kitchenSel.index, f.dir), kitchenCtx);
    if ("error" in res) { noRoomToast(res.error); return; }
    setKitchen(k => ({ ...k, runs: res.runs }));
    if (!res.runs.some(r => r.id === run.id)) { setKitchenSel(null); return; }
    if (nextIndex) {
      const n = nextIndex(kitchenSel.index);
      setKitchenSel(n === null ? null : { runId: run.id, index: n });
    }
  };
  // Factory order pack (lib/production): built here from the kitchen as drawn,
  // loaded on demand so the drawings/PDF code stays out of the canvas bundle.
  const downloadFactoryPack = async (opts: { parts: boolean }) => {
    const [{ placeKitchen }, { buildOrderPack }, me] = await Promise.all([
      import("@/lib/production/placement"),
      import("@/lib/production/pack"),
      import("@/lib/api/auth").then(m => m.getCurrentUser()).catch(() => null),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const pid = currentProject?.id ?? "draft";
    const input = placeKitchen({
      kitchen, walls: kitchenCtx.walls, size: openingPlanSize, openings,
      order: {
        orderNo: `${pid.slice(0, 8).toUpperCase()}-${today.replace(/-/g, "")}`,
        client: (me && me.success ? me.data.user.full_name : "") || "",
        project: currentProject?.name || "Kitchen",
        date: today,
      },
    });
    const pack = buildOrderPack(input, undefined, { parts: opts.parts });
    const url = URL.createObjectURL(new Blob([pack.zip as BlobPart], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url; a.download = pack.filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const kitchenFits = (r: KitchenRun) => runProblem({ run: r, ...kitchenCtx, runs: kitchen.runs }) === null;

  // Corner conflicts (lib/production/corners): units whose doors or drawers
  // can't open because the other run stands in front of them. Shown live in
  // the kitchen panel; the order pack refuses until they are fixed (K1).
  const [kitchenCorners, setKitchenCorners] = useState<BlockedFront[]>([]);
  // hob clearances (K8): checked with the same code the order pack uses
  const [kitchenHob, setKitchenHob] = useState<HobProblem[]>([]);
  const [kitchenFinishing, setKitchenFinishing] = useState<{ endPanels: number; fillers: number } | undefined>(undefined);
  const planW = openingPlanSize.totalW, planD = openingPlanSize.totalD;
  useEffect(() => {
    if (!kitchenEdit || !kitchen.runs.length) return;
    let alive = true;
    Promise.all([import("@/lib/production/placement"), import("@/lib/production/corners"), import("@/lib/production/ends"), import("@/lib/production/parts"), import("@/lib/production/rules")])
      .then(([{ placeKitchen }, { blockedFronts }, { runEnds }, { kitchenParts }, { rulesById }]) => {
        if (!alive) return;
        const input = placeKitchen({ kitchen, walls: kitchenCtx.walls, size: { totalW: planW, totalD: planD }, openings, order: { orderNo: "", client: "", project: "", date: "" } });
        // Only store results that changed: a fresh-but-equal array would
        // re-render the page for nothing.
        const same = <T,>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
        const corners = blockedFronts(input);
        setKitchenCorners(prev => (same(prev, corners) ? prev : corners));
        const ends = runEnds(input);
        const hob = hobProblems(input.runs, (ri, i) => `${input.runs[ri].code}-${String(i + 1).padStart(2, "0")}`,
          (ri, end) => ends.get(input.runs[ri].code)?.[end].kind === "wall");
        setKitchenHob(prev => (same(prev, hob) ? prev : hob));
        // end panels and fillers for the estimate, counted as the pack counts them (K7)
        try {
          const fin = kitchenParts(input, rulesById(input.production?.rules)).finishing;
          const next = { endPanels: fin.filter(f => f.kind === "end panel" || f.kind === "finished side").length, fillers: fin.filter(f => f.kind === "wall filler" || f.kind === "corner filler").length };
          setKitchenFinishing(prev => (same(prev, next) ? prev : next));
        } catch { setKitchenFinishing(undefined); }
      })
      .catch(() => undefined);
    return () => { alive = false; };
    // kitchenCtx and openingPlanSize are rebuilt every render; depend on the
    // values, not the objects (an object here re-ran this after every render,
    // and with a unit placed that looped forever and froze the page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kitchenEdit, kitchen, rfWalls, openings, planW, planD]);
  const fixKitchenCorner = (b: BlockedFront, on: boolean) => {
    const run = kitchen.runs.find(r => r.modules.some(m => m.id === b.moduleId));
    const f = run ? frameOf(run, kitchenCtx.walls, openingPlanSize) : null;
    if (!run || !f) return;
    const i = run.modules.findIndex(m => m.id === b.moduleId);
    let base: KitchenRun = run;
    if (on && !b.blind && b.widenTo) {
      // too narrow for a door beside the covered part: a wider door cabinet first
      const wider = runEdits.width(runEdits.replace(run, i, "base-door"), i, b.widenTo / 1000, f.dir, kitchenFits);
      if (!wider) { noRoomToast(`There isn't room to widen ${b.code} — move ${b.against} away from the corner instead.`); return; }
      base = wider;
    }
    const marked: KitchenRun = { ...base, modules: base.modules.map((m, k) => (k === i ? { ...m, blindCorner: on || undefined } : m)) };
    const res = changeRun(kitchen, run.id, () => marked, kitchenCtx);
    if ("error" in res) { noRoomToast(res.error); return; }
    setKitchen(k => ({ ...k, runs: res.runs }));
  };

  useEffect(() => {
    if (!kitchenEdit || viewMode !== "3d") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable) return;
      if (e.key === "Escape") { if (kitchenAdd) setKitchenAdd(null); else setKitchenSel(null); }
      else if ((e.key === "Delete" || e.key === "Backspace") && kitchenSel) {
        e.preventDefault();
        editKitchenRun((r, i, dir) => runEdits.remove(r, i, dir), () => null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kitchenEdit, kitchenAdd, kitchenSel, kitchen, viewMode]);

  // ── show / hide ──
  const pieceHidden = (f: PlacedFurniture) => {
    const cat = f.modelId ? catalogById(f.modelId) : undefined;
    return isHidden(f, cat, isLightFixture(f), hidden);
  };
  const visibleFurniture = nothingHidden(hidden) ? placedFurniture : placedFurniture.filter(f => !pieceHidden(f));
  const visRows = visibilityRows(
    placedFurniture,
    f => {
      const cat = f.modelId ? catalogById(f.modelId) : undefined;
      return cat ? { category: cat.category, typeId: cat.typeId, typeName: typeById(cat.typeId)?.name ?? cat.name } : undefined;
    },
    f => isLightFixture(f),
    hidden,
    g => (g === LIGHTING ? "Lighting" : CATEGORY_LABELS[g as FurnitureCategory] ?? g),
  );
  const changeHidden = (next: HiddenSet) => {
    setHidden(pruneHidden(next, new Set(placedFurniture.map(f => f.id))));
    // a piece that just disappeared can't stay selected
    const sel = placedFurniture.find(f => f.id === selectedFurnitureId);
    if (sel) {
      const cat = sel.modelId ? catalogById(sel.modelId) : undefined;
      if (isHidden(sel, cat, isLightFixture(sel), next)) setSelectedFurnitureId(null);
    }
  };

  // ── ceiling heights: one room or several ──
  const applyRoomHeights = async (ids: string[], metres: number) => {
    const h = cleanCeiling(metres);
    if (!h || !ids.length) return;
    const next = rooms.map(r => (ids.includes(r.id) ? { ...r, height: h } : r));
    setRooms(next);
    if (!currentProject?.id) return;
    setSavingHeights(true);
    try {
      await saveRooms(currentProject.id, next as unknown as Parameters<typeof saveRooms>[1]);
    } catch (err) {
      console.error("Failed to save ceiling heights:", err);
      setToast("Couldn't save the ceiling heights. Try again.");
    } finally {
      setSavingHeights(false);
    }
  };

  // ceiling designs (lib/walls/ceiling), saved on the rooms like their heights
  const applyRoomCeiling = async (ids: string[], spec: CeilingSpec | null) => {
    if (!ids.length) return;
    const next = rooms.map(r => {
      if (!ids.includes(r.id)) return r;
      const { ceiling: _old, ...rest } = r as typeof r & { ceiling?: unknown };
      void _old;
      return (spec ? { ...rest, ceiling: spec } : rest) as typeof r;
    });
    setRooms(next);
    if (!currentProject?.id) return;
    setSavingHeights(true);
    try {
      await saveRooms(currentProject.id, next as unknown as Parameters<typeof saveRooms>[1]);
    } catch (err) {
      console.error("Failed to save the ceiling design:", err);
      setToast("Couldn't save the ceiling design. Try again.");
    } finally {
      setSavingHeights(false);
    }
  };

  const sceneKitchen = {
    // hidden cabinets disappear, unless the kitchen is being edited
    data: hidden.kitchen && !kitchenEdit ? { ...kitchen, runs: [] } : kitchen,
    editing: kitchenEdit && viewMode === "3d" && cameraView !== "inside",
    addKind: kitchenAdd,
    selected: kitchenSel,
    onSelect: setKitchenSel,
    onAddAt: kitchenAddAt,
  };

  const toggleEditOpenings = () => {
    setKitchenEdit(false);
    setKitchenAdd(null);
    setKitchenSel(null);
    setEditOpenings(on => !on);
    setAddOpeningType(null);
    setSelectedOpening(null);
    setSelectedFurnitureId(null);
    setSelectedWall(null);
    setSelectedDoor(null);
    setSelectedFloorRoomId(null);
  };

  useEffect(() => {
    if (!editOpenings || viewMode !== "3d") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
      if (e.key === "Escape") {
        if (addOpeningType) setAddOpeningType(null);
        else setSelectedOpening(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedOpening !== null) {
        e.preventDefault();
        deleteSelectedOpening();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOpenings, addOpeningType, selectedOpening, openings, viewMode]);

  // ── NOOI-11: add rooms by drawing a shape ─────────────────────────────────
  // Plans often miss a room the CV pipeline could not close, or the user wants
  // to sketch one that does not exist yet. Drawn rooms are ordinary polygons in
  // the same 0–100 plan space as detected ones, so everything downstream — 3D
  // floors, wall snapping, containment, AI furnishing — treats them identically.
  const [drawShape, setDrawShape] = useState<"rect" | "circle" | null>(null);
  const [savingRoom, setSavingRoom] = useState(false);

  const handleDrawComplete = async (polygon: [number, number][]) => {
    setDrawShape(null);
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const left = Math.min(...xs), top = Math.min(...ys);
    const boxW = Math.max(...xs) - left, boxH = Math.max(...ys) - top;

    // seed real-world size from the current plan scale so the room is roughly
    // right immediately; the user can correct it in the measurements panel
    const planW = roomDimensionsCm.width / 100, planD = roomDimensionsCm.depth / 100;

    const room = {
      id: `room-${Date.now()}`,
      name: "New Room",
      color: FALLBACK_COLORS[rooms.length % FALLBACK_COLORS.length],
      polygon,
      box: { left, top, width: boxW, height: boxH },
      width: Math.round((boxW / 100) * planW * 10) / 10,
      length: Math.round((boxH / 100) * planD * 10) / 10,
    };

    const next = [...rooms, room];
    setRooms(next as any);
    setSelectedRoomId(room.id);

    if (currentProject?.id) {
      setSavingRoom(true);
      try { await saveRooms(currentProject.id, next as any); }
      catch (err) { console.error("Failed to save room:", err); }
      finally { setSavingRoom(false); }
    }
  };

  // ── NOOI-21: edit AI-detected measurements ─────────────────────────────────
  // The floorplan service estimates room sizes from OCR'd dimension text, and
  // it gets them wrong often enough that they must be correctable. Editing one
  // rescales the whole world, so the change is persisted and the layout
  // re-validation pass (NOOI-19) settles the furniture afterwards.
  const [dimDraft, setDimDraft] = useState<{ w: string; l: string } | null>(null);
  const [savingDims, setSavingDims] = useState(false);

  const selectedRoom = rooms.find(r => r.id === selectedRoomId) ?? null;

  useEffect(() => {
    if (!selectedRoom) { setDimDraft(null); return; }
    setDimDraft({
      w: selectedRoom.width != null ? String(selectedRoom.width) : "",
      l: selectedRoom.length != null ? String(selectedRoom.length) : "",
    });
  }, [selectedRoomId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const saveRoomDimensions = async () => {
    if (!selectedRoom || !dimDraft || !currentProject?.id) return;
    const w = parseFloat(dimDraft.w), l = parseFloat(dimDraft.l);
    if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return;

    const next = rooms.map(r =>
      r.id === selectedRoom.id ? { ...r, width: w, length: l } : r);
    setRooms(next);
    setSavingDims(true);
    try {
      await saveDimensions(currentProject.id, next as any);
    } catch (err) {
      console.error("Failed to save dimensions:", err);
    } finally {
      setSavingDims(false);
    }
  };

  // ── NOOI-22: undo / redo ───────────────────────────────────────────────────
  // Snapshots of the editable scene. Snapshots rather than inverse operations
  // because several systems now move furniture on their own — wall snapping,
  // collision resolution, layout re-validation — and reconstructing an inverse
  // for each of those is far more fragile than remembering the previous state.
  //
  // Changes are coalesced on a short timer so one drag becomes one undo step
  // instead of a hundred.
  type SceneSnapshot = {
    furniture: PlacedFurniture[];
    wallColors: Record<string, string>;
    wallSurfaces: Record<string, string>;
    floorSurfaces: Record<string, string>;
    doorFinishes: Record<string, string>;
    kitchen: KitchenData;
  };

  const undoStack = useRef<SceneSnapshot[]>([]);
  const redoStack = useRef<SceneSnapshot[]>([]);
  const lastSnapshot = useRef<SceneSnapshot | null>(null);
  const applyingHistory = useRef(false);
  const historyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [historyTick, setHistoryTick] = useState(0);   // re-render for button state
  const HISTORY_LIMIT = 50;

  const currentSnapshot = (): SceneSnapshot => ({
    furniture: placedFurniture,
    wallColors, wallSurfaces, floorSurfaces, doorFinishes, kitchen,
  });

  const applySnapshot = (s: SceneSnapshot) => {
    applyingHistory.current = true;
    setPlacedFurniture(s.furniture);
    setWallColors(s.wallColors);
    setWallSurfaces(s.wallSurfaces);
    setFloorSurfaces(s.floorSurfaces);
    setDoorFinishes(s.doorFinishes);
    setKitchen(s.kitchen);
    setKitchenSel(null);
    setSelectedFurnitureId(null);
    setSelectedWall(null);
    setSelectedDoor(null);
  };

  useEffect(() => {
    if (applyingHistory.current) {
      applyingHistory.current = false;
      lastSnapshot.current = currentSnapshot();
      return;
    }
    if (!lastSnapshot.current) {          // first render: baseline only
      lastSnapshot.current = currentSnapshot();
      return;
    }
    if (historyTimer.current) clearTimeout(historyTimer.current);
    historyTimer.current = setTimeout(() => {
      const prev = lastSnapshot.current;
      if (!prev) return;
      undoStack.current.push(prev);
      if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
      redoStack.current = [];             // a new action invalidates the redo path
      lastSnapshot.current = currentSnapshot();
      setHistoryTick(t => t + 1);
    }, 700);
    return () => { if (historyTimer.current) clearTimeout(historyTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedFurniture, wallColors, wallSurfaces, floorSurfaces, doorFinishes, kitchen]);

  const undo = () => {
    if (editOpenings && viewMode === "3d") { undoOpenings(); return; }
    const prev = undoStack.current.pop();
    if (!prev) return;
    if (historyTimer.current) clearTimeout(historyTimer.current);
    redoStack.current.push(currentSnapshot());
    applySnapshot(prev);
    setHistoryTick(t => t + 1);
  };

  const redo = () => {
    if (editOpenings && viewMode === "3d") { undoOpenings(true); return; }
    const next = redoStack.current.pop();
    if (!next) return;
    if (historyTimer.current) clearTimeout(historyTimer.current);
    undoStack.current.push(currentSnapshot());
    applySnapshot(next);
    setHistoryTick(t => t + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      // Redo: ⌘Y / Ctrl+Y everywhere, plus ⇧⌘Z for the macOS convention.
      // Deliberately not ⌘X — that is Cut, and shadowing it would surprise
      // anyone who selects something and expects it to be cut.
      if (k === "y") { e.preventDefault(); redo(); return; }
      if (k !== "z") return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedFurniture, wallColors, wallSurfaces, floorSurfaces, doorFinishes, kitchen, editOpenings, openings, viewMode]);

  // Tooltips should name the shortcut the user actually presses.
  const isMac = typeof navigator !== "undefined"
    && /Mac|iPhone|iPad/i.test(navigator.userAgent);
  const undoHint = isMac ? "⌘Z" : "Ctrl+Z";
  const redoHint = isMac ? "⌘Y" : "Ctrl+Y";

  const openingHistory = editOpenings && viewMode === "3d";
  const canUndo = (openingHistory ? openingUndo.current : undoStack.current).length > 0;
  const canRedo = (openingHistory ? openingRedo.current : redoStack.current).length > 0;
  void historyTick;   // stacks live in refs; this state forces the re-render

  // ── NOOI-19: re-validate placements after a layout change ─────────────────
  // Editing walls, resizing rooms or re-analysing a plan can leave furniture
  // stranded inside a wall, outside the building, or overlapping. Rather than
  // silently leaving a broken scene, everything is re-settled with the same
  // rules used during manual placement, and the user is told what moved.
  const layoutSig = useRef<string>("");
  const [revalidateNote, setRevalidateNote] = useState<string | null>(null);

  const revalidatePlacements = () => {
    const walls = worldWalls();
    const polys: Poly[] = roomWorldRects()
      .map(r => r.polygon ?? [
        [r.rect.x, r.rect.z],
        [r.rect.x + r.rect.w, r.rect.z],
        [r.rect.x + r.rect.w, r.rect.z + r.rect.d],
        [r.rect.x, r.rect.z + r.rect.d],
      ] as Poly);
    if (polys.length === 0) return;

    let moved = 0;
    setPlacedFurniture(prev => {
      const settled: Footprint[] = [];
      const next = prev.map(f => {
        // ceiling and wall mounts get their position from mountType
        if ((f.mountType ?? "floor") !== "floor") return f;
        const w = (f.width ?? 0) / 100, d = (f.depth ?? 0) / 100;
        if (!w || !d) return f;

        let fp: Footprint = {
          x: f.position[0], z: f.position[2],
          w, d, rotation: f.rotation ?? 0, id: f.id,
        };

        // still inside a room?
        const inside = polys.some(p => pointInPoly(fp.x, fp.z, p));
        if (!inside) {
          // nearest room centroid is a predictable, explainable destination —
          // better than guessing at an edge the user cannot see
          let best: Poly | null = null, bestD = Infinity;
          for (const p of polys) {
            const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
            const cz = p.reduce((s, q) => s + q[1], 0) / p.length;
            const dist = (fp.x - cx) ** 2 + (fp.z - cz) ** 2;
            if (dist < bestD) { bestD = dist; best = p; }
          }
          if (best) {
            fp.x = best.reduce((s, q) => s + q[0], 0) / best.length;
            fp.z = best.reduce((s, q) => s + q[1], 0) / best.length;
          }
        }

        // clear of walls, and clear of everything already settled
        if (walls.length > 0 && prefersWall(f.name, f.modelId)) {
          const snap = snapToWall(fp, walls, 0.8);
          if (snap.snapped) fp = { ...fp, x: snap.x, z: snap.z, rotation: snap.rotation };
        }
        if (walls.length > 0) fp = pushOutOfWalls(fp, walls);
        fp = resolveCollision(fp, settled);
        if (walls.length > 0) fp = pushOutOfWalls(fp, walls);
        settled.push(fp);

        const dx = Math.abs(fp.x - f.position[0]), dz = Math.abs(fp.z - f.position[2]);
        if (dx > 0.01 || dz > 0.01) moved++;

        return {
          ...f,
          position: [fp.x, supportHeightAt(fp.x, fp.z, f, f.id), fp.z] as [number, number, number],
          rotation: fp.rotation,
        };
      });
      return next;
    });

    if (moved > 0) {
      setRevalidateNote(`${moved} item${moved !== 1 ? "s" : ""} repositioned after the layout changed.`);
      setTimeout(() => setRevalidateNote(null), 6000);
    }
  };

  // Only when the layout actually changes — never on first load, which would
  // move furniture the user deliberately placed.
  useEffect(() => {
    const sig = JSON.stringify([
      rfWalls.map(w => [w.x1, w.y1, w.x2, w.y2, w.thickness]),
      rooms.map(r => r.id),
    ]);
    if (!layoutSig.current) { layoutSig.current = sig; return; }
    if (sig === layoutSig.current) return;
    layoutSig.current = sig;
    if (placedFurniture.length > 0) revalidatePlacements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfWalls, rooms]);

  // ── Panorama seam test (temporary) ────────────────────────────────────────
  // Not a feature. Run __nooiPanoTest() from the console in 3D mode; it
  // downloads two adjacent 90° views with an overlap so we can check whether
  // separately-rendered faces still match where they meet. Delete once that
  // question is settled either way.
  useEffect(() => {
    (window as any).__nooiPanoTest = () => capturePanoPair(sceneRef.current);
    return () => { delete (window as any).__nooiPanoTest; };
  }, []);

  /** Put every product the AI chose into the cart (one line per product). */
  const addShopSummaryToCart = () => {
    if (!shopSummary) return;
    const cart = useCartStore.getState();
    for (const i of shopSummary.items) {
      if (!i.variantId) continue;
      if (i.config && Object.keys(i.config).length && i.listing) {
        addCartLine({
          variantId: i.variantId, basePrice: i.basePrice ?? i.price, listing: i.listing,
          listedWidth: i.listedWidth ?? null, config: i.config, quantity: i.qty,
          product: { title: i.title, retailer_name: i.vendor ?? undefined, image: i.image ?? undefined },
        });
        continue;
      }
      const existing = cart.items.find(c => c.variant_id === i.variantId && !c.config_key);
      if (existing) {
        cart.updateQuantityOptimistic(existing.id, existing.quantity + i.qty);
        continue;
      }
      cart.addItemOptimistic({
        id: i.variantId,
        variant_id: i.variantId,
        quantity: i.qty,
        product_data: { title: i.title, price: i.price, retailer_name: i.vendor ?? undefined, image: i.image ?? undefined },
      });
    }
    setShopSummary(s => (s ? { ...s, added: true } : s));
  };

  const handleAssistantCommand = async (command: string): Promise<boolean> => {
    if (FURNISH_VERB.test(command) && FURNISH_NOUN.test(command)) {
      return handleFurnish(command);
    }
    return handleSceneRender(command);
  };

  // ── Share (public read-only link) ──────────────────────────────────────────
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareEnabled, setShareEnabled] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const shareUrl = shareToken && typeof window !== "undefined"
    ? `${window.location.origin}/share/${shareToken}`
    : null;

  const handleToggleShare = async (enabled: boolean) => {
    if (!currentProject?.id || shareBusy) return;
    setShareBusy(true);
    try {
      const data = await toggleShare(currentProject.id, enabled);
      setShareEnabled(data.share_enabled);
      setShareToken(data.share_token);
    } catch (err) {
      console.error("Share toggle failed:", err);
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch { /* clipboard unavailable — user can select manually */ }
  };

  // ── Export (PNG snapshot / GLB model) ──────────────────────────────────────
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const exportFileBase = (currentProject?.name || "nooi-design")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "nooi-design";

  const triggerDownload = (href: string, filename: string) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleExportPng = () => {
    setExportMenuOpen(false);
    const dataUrl = sceneRef.current?.captureImage();
    if (!dataUrl) return;
    triggerDownload(dataUrl, `${exportFileBase}.png`);
  };

  const handleExportGlb = async () => {
    setExportMenuOpen(false);
    if (!sceneRef.current?.exportGlb) return;
    setExporting(true);
    try {
      const blob = await sceneRef.current.exportGlb();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      triggerDownload(url, `${exportFileBase}.glb`);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      console.error("GLB export failed:", err);
    } finally {
      setExporting(false);
    }
  };

  // ── Project picture ───────────────────────────────────────────────────────
  // The standard 3D overview of the home, saved as the project's thumbnail:
  // "Shop this room" and the dashboard card show it. Taken when the user goes
  // to the shop from 3D, and quietly a few seconds after the design changes
  // in 3D (so it is current even when they shop from the 2D plan later).
  // Without one, the marketplace and dashboard fall back to the 2D plan image.
  const projectHasThumb = useRef(false);
  /** the design as of the last saved picture */
  const thumbSig = useRef<string | null>(null);
  const designSig = () => JSON.stringify([placedFurniture, rfWalls, openings, wallColors, wallSurfaces, floorSurfaces, doorFinishes]);
  const canCaptureOverview = viewMode === "3d" && cameraView !== "inside" && !walkthroughActive && !pathTracing;

  const captureProjectThumb = (): Promise<void> | null => {
    const id = currentProject?.id;
    if (!id || !canCaptureOverview) return null;
    const url = sceneRef.current?.captureOverview?.();
    if (!url) return null;
    rememberProjectThumb(id, url);
    const sig = designSig();
    return saveThumbnail(id, url)
      .then(() => { projectHasThumb.current = true; thumbSig.current = sig; })
      .catch(err => console.warn("Could not save the project picture:", err));
  };
  const captureProjectThumbRef = useRef(captureProjectThumb);
  useEffect(() => { captureProjectThumbRef.current = captureProjectThumb; });

  useEffect(() => {
    if (!canCaptureOverview || !currentProject?.id || rfWalls.length === 0) return;
    const sig = designSig();
    // first look at a project that already has a picture: take it as current
    if (thumbSig.current === null && projectHasThumb.current) { thumbSig.current = sig; return; }
    if (sig === thumbSig.current) return;
    // wait for models to finish loading and the user to pause
    const t = setTimeout(() => { void captureProjectThumbRef.current(); }, 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCaptureOverview, currentProject?.id, placedFurniture, rfWalls, openings, wallColors, wallSurfaces, floorSurfaces, doorFinishes]);

  // ── Furniture list (PDF) ──────────────────────────────────────────────────
  // For users who design here but build or buy elsewhere: every placed piece,
  // grouped by room, with real sizes, finish, mounting and quantity, plus the
  // floor plan with item numbers. Built in the browser from what the canvas
  // already holds; no prices (lib/export/furnitureSheet + furnitureSheetPdf).
  const handleExportSheet = async () => {
    setExportMenuOpen(false);
    if (placedFurniture.length === 0) {
      noRoomToast("Add some furniture first — the list is made from what is placed in the plan.");
      return;
    }
    setExporting(true);
    try {
      // shop pieces need their details (name, vendor, picture) loaded
      await ensureShopItems(placedFurniture.map(f => f.modelId));
      const totalW = roomDimensionsCm.width / 100, totalD = roomDimensionsCm.depth / 100;
      const vs = roomDimensionsCm.visualScale || 1;
      // what each model is really made of, read from its 3D file
      const { modelFinish } = await import("@/lib/export/modelFinish");
      const finishes = new Map<string, Awaited<ReturnType<typeof modelFinish>>>();
      await Promise.all([...new Set(placedFurniture.map(f => f.modelId).filter((id): id is string => !!id))]
        .map(async id => {
          const cat = catalogById(id);
          if (cat?.path && !cat.procedural) finishes.set(id, await modelFinish(cat.path));
        }));
      const sheet = buildFurnitureSheet({
        furniture: placedFurniture, rooms, totalW, totalD, visualScale: vs, finishes,
      });
      const { downloadFurnitureSheetPdf } = await import("@/lib/export/furnitureSheetPdf");
      await downloadFurnitureSheetPdf({
        sheet,
        projectName: currentProject?.name || "My design",
        fileName: `${exportFileBase}-furniture-list.pdf`,
        plan: { totalW, totalD, visualScale: vs, walls: rfWalls, openings, rooms },
      });
    } catch (err) {
      console.error("Furniture list export failed:", err);
      noRoomToast("Couldn't create the furniture list. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#f5f5f5] overflow-hidden" style={{ fontFamily: "'Inter', sans-serif" }}>

      {/* Navbar */}
      <header className="h-[56px] border-b border-[#e5e5e5] bg-white flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push("/dashboard")} className="flex items-center gap-1 px-2 py-1.5 hover:bg-[#fafafa] rounded-full text-[12px] font-medium text-[#525252]">
            <ChevronLeft size={16} />Dashboard
          </button>
          <div className="h-5 w-px bg-[#e5e5e5]" />
          <div className="w-7 h-7 bg-[#c7de7d] rounded-[10px] flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#003832" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>
            </svg>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-[14px] font-semibold text-[#0a0a0a]">{currentProject?.name || "Untitled Project"}</span>
            <span className="text-[12px] text-[#737373]">— {viewMode === "3d" ? "3D Scene" : "Floor plan"}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">

          {/* Undo / redo */}
          {!walkthroughActive && (
            <div className="flex items-center gap-0.5 mr-1">
              <button
                onClick={undo}
                disabled={!canUndo}
                title={`Undo (${undoHint})`}
                className="w-8 h-8 flex items-center justify-center rounded-full border border-[#e5e5e5] text-[#525252] hover:bg-gray-50 disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Undo2 size={14} />
              </button>
              <button
                onClick={redo}
                disabled={!canRedo}
                title={`Redo (${redoHint})`}
                className="w-8 h-8 flex items-center justify-center rounded-full border border-[#e5e5e5] text-[#525252] hover:bg-gray-50 disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <Redo2 size={14} />
              </button>
            </div>
          )}

          {/* Furniture count — opens the item list and the route into the shop.
              Hidden during walkthrough to save header space. */}
          {viewMode === "3d" && !walkthroughActive && placedFurniture.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setFurnitureListOpen(o => !o)}
                aria-expanded={furnitureListOpen}
                aria-haspopup="dialog"
                title="See everything in this room"
                className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-[12px] font-medium text-[#004643] transition-colors
                            focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#004643]
                            ${furnitureListOpen
                              ? "bg-[#c7de7d] border-[#c7de7d]"
                              : "bg-[#f0f7f6] border-[#c7de7d] hover:bg-[#e4f0ee]"}`}
              >
                <Sofa size={12} />{placedFurniture.length} item{placedFurniture.length !== 1 ? "s" : ""}
              </button>

              {furnitureListOpen && (
                <FurnitureListPanel
                  items={placedFurniture}
                  selectedId={selectedFurnitureId}
                  onSelect={setSelectedFurnitureId}
                  onClose={() => setFurnitureListOpen(false)}
                  onShop={goToShop}
                  shopBusy={shopBusy}
                />
              )}
            </div>
          )}

          {/* ── Walkthrough idle: start button ── */}
          {viewMode === "3d" && !walkthroughActive && (
            <button
              id="btn-walkthrough-start"
              onClick={startWalkthrough}
              disabled={rooms.length < 2}
              title={rooms.length < 2 ? "Need at least 2 rooms" : "Start 3D walkthrough"}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[#004643] rounded-full text-[12px] font-medium text-[#004643] hover:bg-[#f0f7f6] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Video size={13} />Walkthrough
            </button>
          )}

          {/* ── Walkthrough active: live control bar ── */}
          {viewMode === "3d" && walkthroughActive && (
            <>
              {/* Progress pill & active room status */}
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-[#f0f7f6] border border-[#c7de7d] rounded-full">
                <div className="w-[64px] h-[4px] bg-[#e0e0e0] rounded-full overflow-hidden shrink-0">
                  <div
                    className="h-full bg-[#004643] rounded-full"
                    style={{ width: `${Math.round(walkthroughProgress * 100)}%`, transition: "width 0.1s linear" }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-[#004643] tabular-nums shrink-0">
                  {Math.round(walkthroughProgress * 100)}%
                </span>
                {walkthroughStatusText && (
                  <>
                    <div className="w-px h-3 bg-[#c7de7d] shrink-0" />
                    <span className="text-[11px] font-medium text-[#003832] truncate max-w-[260px]">
                      {walkthroughStatusText}
                    </span>
                  </>
                )}
              </div>

              {/* Pause / Resume */}
              <button
                id="btn-walkthrough-pause"
                onClick={togglePause}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-[#e5e5e5] rounded-full hover:bg-[#f5f5f5] text-[12px] font-medium text-[#525252] transition-all"
              >
                {walkthroughPaused
                  ? <><Play size={13} />Resume</>
                  : <><Pause size={13} />Pause</>}
              </button>

              {/* Stop */}
              <button
                id="btn-walkthrough-stop"
                onClick={stopWalkthrough}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-[#e5e5e5] rounded-full hover:bg-[#f5f5f5] text-[12px] font-medium text-[#525252] transition-all"
              >
                <Square size={11} fill="currentColor" />Stop
              </button>

              {/* Record / Save .webm */}
              <button
                id="btn-walkthrough-record"
                onClick={toggleRecording}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-all border ${
                  isRecording
                    ? "bg-[#ef4444] text-white border-[#ef4444] hover:bg-[#dc2626]"
                    : "border-[#e5e5e5] text-[#525252] hover:bg-[#f5f5f5]"
                }`}
              >
                {isRecording
                  ? <><Square size={11} fill="currentColor" />Save .webm</>
                  : <><Circle size={11} className="text-[#ef4444]" fill="currentColor" />Record</>}
              </button>
            </>
          )}

          <button
            onClick={() => setShareOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-[#e5e5e5] rounded-full hover:bg-gray-50 text-[12px] font-medium text-[#525252]"
          >
            <Share2 size={14} />Share
          </button>
          <div className="relative">
            <button
              onClick={() => setExportMenuOpen(o => !o)}
              disabled={exporting}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#004643] rounded-full hover:bg-[#003633] text-[12px] font-medium text-white disabled:opacity-60"
            >
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Export
            </button>
            {exportMenuOpen && (
              <>
                {/* click-away backdrop */}
                <div className="fixed inset-0 z-40" onClick={() => setExportMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1.5 z-50 w-[230px] bg-white border border-[#e5e5e5] rounded-[12px] shadow-[0_12px_24px_-4px_rgba(0,0,0,0.12)] py-1.5">
                  <button
                    onClick={handleExportPng}
                    disabled={viewMode !== "3d"}
                    className="w-full flex items-start gap-2.5 px-3.5 py-2 hover:bg-[#fafafa] disabled:opacity-40 disabled:cursor-not-allowed text-left"
                  >
                    <ImageIcon size={15} className="mt-[1px] shrink-0 text-[#004643]" />
                    <span>
                      <span className="block text-[12px] font-medium text-[#0a0a0a]">Export as image</span>
                      <span className="block text-[11px] text-[#737373]">PNG snapshot of the current view</span>
                    </span>
                  </button>
                  <button
                    onClick={handleExportGlb}
                    disabled={viewMode !== "3d" || exporting}
                    className="w-full flex items-start gap-2.5 px-3.5 py-2 hover:bg-[#fafafa] disabled:opacity-40 disabled:cursor-not-allowed text-left"
                  >
                    <Box size={15} className="mt-[1px] shrink-0 text-[#004643]" />
                    <span>
                      <span className="block text-[12px] font-medium text-[#0a0a0a]">Export as 3D model</span>
                      <span className="block text-[11px] text-[#737373]">GLB file with rooms &amp; furniture</span>
                    </span>
                  </button>
                  <button
                    onClick={handleExportSheet}
                    disabled={exporting}
                    className="w-full flex items-start gap-2.5 px-3.5 py-2 hover:bg-[#fafafa] disabled:opacity-40 disabled:cursor-not-allowed text-left"
                  >
                    <FileText size={15} className="mt-[1px] shrink-0 text-[#004643]" />
                    <span>
                      <span className="block text-[12px] font-medium text-[#0a0a0a]">Furniture list (PDF)</span>
                      <span className="block text-[11px] text-[#737373]">Sizes &amp; finishes by room, with a plan</span>
                    </span>
                  </button>
                  {viewMode !== "3d" && (
                    <p className="px-3.5 pt-1.5 pb-1 text-[11px] text-[#a3a3a3] border-t border-[#f0f0f0] mt-1">
                      Switch to 3D view to export an image or 3D model
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex flex-row flex-1 overflow-hidden p-3 gap-3 min-w-0">

        {/* Left Panel */}
        <aside className="shrink-0 bg-white flex flex-col overflow-visible rounded-[16px] border border-[#e5e5e5] shadow-[0_12px_24px_-4px_rgba(0,0,0,0.06)]" style={{ width: 280 }}>
          <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
            <div className="w-[26px] h-[26px] rounded-full bg-[#003832] flex items-center justify-center shrink-0">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="4" stroke="white" strokeWidth="1.2"/><circle cx="6" cy="6" r="1.5" fill="white"/></svg>
            </div>
            <span className="text-[13px] font-semibold text-[#0a0a0a]">AI Design Assistant</span>
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-hide px-4 pb-4 flex flex-col gap-3">
            <div className="bg-[#f5f5f5] rounded-[10px] px-3.5 py-3">
              <p className="text-[12px] leading-[1.55] text-[#404040]">
                {viewMode === "3d"
                  ? "Drag furniture from the right panel into the 3D scene. Click to select, then rotate or delete."
                  : "Describe the room or style you want and I'll generate a design for you."}
              </p>
            </div>
            {/* What "furnish / decorate" uses: Nooi's models, or real products */}
            <div className="rounded-[10px] border border-[#e5e5e5] px-3 py-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#737373]">Furnish with</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-[#f5f5f5] p-1">
                {(["library", "shop"] as const).map(src => (
                  <button key={src} type="button" onClick={() => setFurnishSource(src)} aria-pressed={furnishSource === src}
                    className={`rounded-md py-1.5 text-[12px] font-medium transition ${furnishSource === src ? "bg-white text-[#004643] shadow-sm" : "text-[#737373] hover:text-[#404040]"}`}>
                    {src === "library" ? "Nooi library" : "Real products"}
                  </button>
                ))}
              </div>
              {furnishSource === "shop" && (
                <label className="mt-2 flex items-center gap-2 text-[12px] text-[#404040]">
                  Budget
                  <span className="flex flex-1 items-center rounded-md border border-[#e5e5e5] bg-white px-2">
                    <span className="text-[11px] text-[#737373]">{DEFAULT_CURRENCY}</span>
                    <input value={furnishBudget} onChange={e => setFurnishBudget(e.target.value)} inputMode="numeric"
                      placeholder="No limit" aria-label="Budget"
                      className="w-full bg-transparent px-1.5 py-1.5 text-[12px] focus:outline-none" />
                  </span>
                </label>
              )}
              <p className="mt-1.5 text-[11px] leading-snug text-[#737373]">
                {furnishSource === "shop"
                  ? "Try \"decorate my bedroom\". I'll use pieces from Nooi's vendors that you can buy."
                  : "Try \"decorate my bedroom\". Add \"under 8000\" to use real products within a budget."}
              </p>
            </div>
            {isGeneratingRender && (
              <div className="bg-[#f5f5f5] rounded-[10px] px-3.5 py-4 flex items-center gap-2.5">
                <Loader2 size={14} className="animate-spin text-[#004643]" />
                <p className="text-[12px] text-[#404040]">Generating your design…</p>
              </div>
            )}
            {isFurnishing && (
              <div className="bg-[#f5f5f5] rounded-[10px] px-3.5 py-4 flex items-center gap-2.5">
                <Loader2 size={14} className="animate-spin text-[#004643]" />
                <p className="text-[12px] text-[#404040]">Choosing and placing furniture…</p>
              </div>
            )}
            {revalidateNote && (
              <div className="rounded-[10px] px-3.5 py-3 border bg-[#fffbeb] border-[#fde68a]">
                <p className="text-[12px] leading-[1.55] text-[#92400e]">{revalidateNote}</p>
              </div>
            )}
            {assistantMsg && !isFurnishing && (
              <div className={`rounded-[10px] px-3.5 py-3 border ${
                assistantMsg.kind === "ok"
                  ? "bg-[#f0f7f6] border-[#c7de7d]"
                  : "bg-[#fef2f2] border-[#fecaca]"
              }`}>
                <p className={`text-[12px] leading-[1.55] ${
                  assistantMsg.kind === "ok" ? "text-[#004643]" : "text-[#b91c1c]"
                }`}>{assistantMsg.text}</p>
              </div>
            )}
            {shopSummary && !isFurnishing && (
              <div className="rounded-[10px] border border-[#e5e5e5] bg-white px-3.5 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12px] font-semibold text-[#0a0a0a]">Products in this room</span>
                  <span className="text-[13px] font-semibold text-[#004643]">{formatMoney(shopSummary.total, shopSummary.currency)}</span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {shopSummary.items.map(i => (
                    <li key={i.productId} className="flex items-center gap-2">
                      <span className="h-8 w-8 shrink-0 overflow-hidden rounded-md bg-[#f5f5f5]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {i.image && <img src={i.image} alt="" className="h-full w-full object-cover" />}
                      </span>
                      <a href={`/marketplace/${i.productId}`} target="_blank" rel="noopener noreferrer"
                        className="min-w-0 flex-1 text-[11.5px] leading-tight text-[#404040] hover:underline">
                        <span className="block truncate">{i.qty > 1 ? `${i.qty} × ` : ""}{i.title}</span>
                        <span className="block truncate text-[10.5px] text-[#a3a3a3]">{i.vendor ?? "Nooi vendor"}</span>
                      </a>
                      <span className="shrink-0 text-[11.5px] text-[#404040]">{formatMoney(i.price * i.qty, shopSummary.currency)}</span>
                    </li>
                  ))}
                </ul>
                {shopSummary.added ? (
                  <button type="button" onClick={() => router.push("/cart")}
                    className="mt-3 w-full rounded-full border border-[#004643] py-2 text-[12px] font-medium text-[#004643] hover:bg-[#f0f7f6]">
                    Added — go to cart
                  </button>
                ) : (
                  <button type="button" onClick={addShopSummaryToCart}
                    className="mt-3 w-full rounded-full bg-[#004643] py-2 text-[12px] font-medium text-white hover:bg-[#003836]">
                    Add all to cart
                  </button>
                )}
              </div>
            )}
            {renderError && (
              <div className="bg-[#fef2f2] border border-[#fecaca] rounded-[10px] px-3.5 py-3">
                <p className="text-[12px] text-[#b91c1c]">{renderError}</p>
              </div>
            )}
            {generatedImageUrl && !isGeneratingRender && (
              <button
                onClick={() => { setCompareMode(false); setViewerUrl(generatedImageUrl); }}
                className="group relative rounded-[10px] overflow-hidden border border-[#e5e5e5] block w-full"
                title="View full size"
              >
                <img src={generatedImageUrl} alt="AI render" className="w-full h-auto block" />
                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 px-2.5 py-1.5 bg-white/95 rounded-full text-[11px] font-medium text-[#0a0a0a]">
                    <Maximize2 size={12} />View full size
                  </span>
                </span>
              </button>
            )}
            {renders.length > 1 && (
              <div>
                <p className="text-[10px] font-semibold text-[#737373] tracking-[0.06em] uppercase mb-2">
                  Renders ({renders.length})
                </p>
                <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
                  {renders.map(r => (
                    <button
                      key={r.at}
                      onClick={() => {
                        setGeneratedImageUrl(r.url);
                        setCompareMode(false);
                        setViewerUrl(r.url);
                      }}
                      className={`shrink-0 w-[64px] h-[48px] rounded-[8px] overflow-hidden border transition-all hover:scale-105 ${
                        generatedImageUrl === r.url ? "border-[#004643] ring-2 ring-[#c7de7d]" : "border-[#e5e5e5]"
                      }`}
                    >
                      <img src={r.url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {viewMode === "3d" && selectedFurniture && (
              <div className="bg-[#f0f7f6] border border-[#c7de7d] rounded-[12px] p-3">
                <p className="text-[11px] font-semibold text-[#004643] mb-1">Selected: {selectedFurniture.name}</p>
                <p className="text-[10px] text-[#737373] mb-3">{selectedFurniture.width} × {selectedFurniture.depth} cm</p>
                <div className="flex gap-2">
                  <button onClick={handleRotate} className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-white border border-[#e5e5e5] rounded-[8px] text-[11px] font-medium text-[#525252] hover:border-[#004643] hover:text-[#004643] transition-all">
                    <RotateCw size={12} />Rotate
                  </button>
                  <button onClick={() => setFocusNonce(n => n + 1)} title="Bring the camera to this piece" className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-white border border-[#e5e5e5] rounded-[8px] text-[11px] font-medium text-[#525252] hover:border-[#004643] hover:text-[#004643] transition-all">
                    <Crosshair size={12} />Focus
                  </button>
                  <button onClick={handleDelete} className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-white border border-[#e5e5e5] rounded-[8px] text-[11px] font-medium text-[#ef4444] hover:border-[#ef4444] transition-all">
                    <Trash2 size={12} />Delete
                  </button>
                </div>
              </div>
            )}
          </div>

          <CanvasPromptBox
            projectId={currentProject?.id}
            onCommand={handleAssistantCommand}
            onGenerateStart={() => { setIsGeneratingRender(true); setRenderError(null); }}
            onGenerateSuccess={url => {
              setGeneratedImageUrl(url);
              setRenders(prev => [{ url, at: Date.now() }, ...prev]);
              setCompareMode(false);
              setViewerUrl(url);
              setIsGeneratingRender(false);
            }}
            onGenerateError={msg => { setRenderError(msg); setIsGeneratingRender(false); }}
          />
        </aside>

        {/* Center Canvas */}
        <main
          ref={canvasRef}
          className={`flex-1 flex flex-col min-w-0 overflow-hidden relative bg-white rounded-[16px] shadow-[0_1px_3px_rgba(0,0,0,0.02)] transition-all border ${
            isDragOverCanvas && viewMode === "3d" ? "border-[#004643] border-2" : "border-[#e5e5e5]"
          }`}
          onDragOver={e => { e.preventDefault(); if (viewMode === "3d") setIsDragOverCanvas(true); }}
          onDragLeave={() => setIsDragOverCanvas(false)}
          onDrop={handleDrop3D}
        >
          {/* 2D / 3D toggle */}
          <div className="absolute top-[18px] left-1/2 -translate-x-1/2 z-10 bg-white border border-[#e5e5e5] rounded-full p-[5px] flex items-center gap-[4px] shadow-[0px_4px_6px_rgba(0,0,0,0.05)]">
            {(["2d", "3d"] as const).map(mode => (
              <button
                key={mode}
                onClick={() => {
                  // Stop walkthrough (and any recording) when switching to 2D
                  if (mode === "2d" && walkthroughActive) { stopWalkthrough(); }
                  // The tracer owns the render loop; leaving 3D with it still
                  // active would hand the canvas back half-drawn.
                  if (mode === "2d") setPathTracing(false);
                  setViewMode(mode);
                }}
                className={`flex items-center gap-[6px] px-[16px] py-[6px] rounded-full text-[12px] font-medium transition-all whitespace-nowrap ${
                  viewMode === mode ? "bg-[#003832] text-white shadow-sm" : "text-[#525252] hover:text-[#0a0a0a] hover:bg-[#f5f5f5]"
                }`}
              >
                {mode === "2d" ? "2D Floor Plan" : "3D Walkthrough"}
              </button>
            ))}
          </div>

          {/* Drop hint */}
          {viewMode === "3d" && isDragOverCanvas && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div className="bg-[#004643] text-white px-6 py-3 rounded-full text-[14px] font-semibold shadow-lg">Drop to place furniture</div>
            </div>
          )}

          {/* Toast Notification */}
          {toast && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 bg-[#0a0a0a]/90 text-white border border-[#c7de7d]/40 shadow-xl px-4 py-2.5 rounded-full backdrop-blur-md transition-all">
              <span className="text-[12px] font-medium">{toast}</span>
              {toastAction && (
                <button
                  onClick={toastAction.onClick}
                  className="px-3 py-1 bg-[#004643] hover:bg-[#003633] text-white rounded-full text-[11px] font-semibold transition"
                >
                  {toastAction.label}
                </button>
              )}
            </div>
          )}

          {/* Walkthrough status. The camera controls help lives behind the
               "?" button in the toolbar (ControlsHelp) — as a strip here it
               covered the Doors & windows and Kitchen buttons. */}
          {viewMode === "3d" && walkthroughActive && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-4 bg-black/50 backdrop-blur-sm text-white/80 text-[11px] px-4 py-2 rounded-full pointer-events-none">
              {!walkthroughPaused ? (
                <><span>🎬 Walkthrough playing</span><span className="opacity-40">·</span><span>⏸ Pause to orbit freely</span></>
              ) : (
                <><span>⏸ Paused — orbit freely</span><span className="opacity-40">·</span><span>▶ Resume when ready</span></>
              )}
            </div>
          )}

          {/* Lighting. A time of day and two dials; the scene works out the
               rest: every lamp placed emits, every opening admits daylight. */}
          {viewMode === "3d" && !(walkthroughActive && !walkthroughPaused) && (
            <div className="absolute bottom-5 left-5 z-10 pointer-events-none [&>*]:pointer-events-auto">
              {kitchenEdit && (
                <KitchenPanel
                  data={kitchen}
                  addKind={kitchenAdd}
                  onAddKind={k => { setKitchenAdd(k); if (k) setKitchenSel(null); }}
                  selected={kitchenSel}
                  onStyle={st => setKitchen(k => ({ ...k, style: st }))}
                  onWidth={cm => editKitchenRun((r, i, dir) => runEdits.width(r, i, cm / 100, dir, kitchenFits))}
                  onReplace={kind => editKitchenRun((r, i) => runEdits.replace(r, i, kind))}
                  onUpper={u => editKitchenRun((r, i) => runEdits.upper(r, i, u))}
                  onMove={by => editKitchenRun((r, i) => runEdits.move(r, i, by), i => i + by)}
                  onInsert={side => editKitchenRun((r, i, dir) => runEdits.insert(r, i, side, newModule("base-door"), dir), i => (side === "left" ? i : i + 1))}
                  onRemove={() => editKitchenRun((r, i, dir) => runEdits.remove(r, i, dir), () => null)}
                  onRemoveRun={() => editKitchenRun(() => null, () => null)}
                  onClose={toggleKitchen}
                  onFactoryPack={downloadFactoryPack}
                  corners={kitchen.runs.length ? kitchenCorners : []}
                  hobProblems={kitchen.runs.length ? kitchenHob : []}
                  finishing={kitchenFinishing}
                  onProduction={o => setKitchen(k => ({ ...k, production: o }))}
                  onFixCorner={fixKitchenCorner}
                />
              )}
              {editOpenings && (
                <div className="mb-2 w-[232px] rounded-[12px] bg-black/70 backdrop-blur-sm p-3.5 text-white">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12px] font-semibold">Doors &amp; windows</span>
                    <button onClick={toggleEditOpenings} title="Done" className="text-white/60 hover:text-white">
                      <X size={14} />
                    </button>
                  </div>
                  <div className="mb-2.5 grid grid-cols-2 gap-1.5">
                    {(["door", "window"] as const).map(t => (
                      <button
                        key={t}
                        onClick={() => { setAddOpeningType(a => (a === t ? null : t)); setSelectedOpening(null); }}
                        className={`flex items-center justify-center gap-1 rounded-[7px] py-1.5 text-[11px] font-medium transition-colors ${
                          addOpeningType === t ? "bg-[#c7de7d] text-[#0a0a0a]" : "bg-white/10 text-white/85 hover:bg-white/20"
                        }`}
                      >
                        <Plus size={12} />{t === "door" ? "Add door" : "Add window"}
                      </button>
                    ))}
                  </div>
                  {cameraView === "inside" ? (
                    <p className="text-[11px] leading-snug text-white/65">Switch to the 3D or Top view to edit doors and windows.</p>
                  ) : addOpeningType ? (
                    <p className="text-[11px] leading-snug text-white/65">
                      Click a wall to place the {addOpeningType}. Green means it fits. Esc to cancel.
                    </p>
                  ) : selectedOpeningInfo ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-0.5 rounded-[8px] bg-white/10 p-0.5">
                        {(["door", "window"] as const).map(t => (
                          <button
                            key={t}
                            onClick={() => t !== selectedOpeningInfo.op.type && updateSelectedOpening({ type: t })}
                            className={`rounded-[6px] py-1 text-[11px] font-medium transition-colors ${
                              selectedOpeningInfo.op.type === t ? "bg-white text-[#0a0a0a]" : "text-white/70 hover:text-white"
                            }`}
                          >
                            {t === "door" ? "Door" : "Window"}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                        Width
                        <span className="flex items-center gap-1">
                          <input
                            key={`${selectedOpening}-${selectedOpeningInfo.widthCm}`}
                            type="number" min={40} max={600} step={1}
                            defaultValue={selectedOpeningInfo.widthCm}
                            onBlur={(e) => {
                              const v = Number(e.currentTarget.value);
                              if (Number.isFinite(v) && v > 0 && v !== selectedOpeningInfo.widthCm) updateSelectedOpening({ widthCm: v });
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                            className="w-[64px] rounded-[6px] bg-white/10 px-2 py-1 text-right text-[11px] text-white outline-none focus:bg-white/20"
                          />
                          cm
                        </span>
                      </label>
                      {selectedOpeningInfo.op.type === "window" && (
                        <>
                          <div>
                            <span className="text-[11px] text-white/75">Style</span>
                            <div className="mt-1 grid grid-cols-2 gap-1">
                              {WINDOW_STYLES.map(ws => {
                                const on = (selectedOpeningInfo.op.style ?? DEFAULT_WINDOW_STYLE) === ws.id;
                                return (
                                  <button
                                    key={ws.id}
                                    title={ws.hint}
                                    onClick={() => !on && updateSelectedOpening({ style: ws.id })}
                                    className={`rounded-[6px] px-1.5 py-1 text-[10.5px] font-medium transition-colors ${
                                      on ? "bg-white text-[#0a0a0a]" : "bg-white/10 text-white/80 hover:bg-white/20"
                                    }`}
                                  >
                                    {ws.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-white/75">Frame</span>
                            <span className="flex items-center gap-1.5">
                              {FRAME_FINISHES.map(fr => {
                                const on = (selectedOpeningInfo.op.frame ?? DEFAULT_FRAME) === fr.id;
                                return (
                                  <button
                                    key={fr.id}
                                    title={fr.name}
                                    aria-label={`${fr.name} frame`}
                                    onClick={() => !on && updateSelectedOpening({ frame: fr.id })}
                                    className={`h-[18px] w-[18px] rounded-full border ${on ? "border-[#c7de7d] ring-2 ring-[#c7de7d]/60" : "border-white/30"}`}
                                    style={{ background: fr.hex }}
                                  />
                                );
                              })}
                            </span>
                          </div>
                        </>
                      )}
                      <p className="text-[10.5px] leading-snug text-white/55">Drag it along the wall to move it.</p>
                      <button
                        onClick={deleteSelectedOpening}
                        className="flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-white/20 py-1.5 text-[11px] text-white/80 hover:bg-red-500/80 hover:text-white"
                      >
                        <Trash2 size={12} />Delete {selectedOpeningInfo.op.type}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] leading-snug text-white/65">
                      Click a door or window to select it, then drag it along its wall.
                    </p>
                  )}
                </div>
              )}
              {heightsOpen && (
                <RoomHeightsPanel
                  rooms={rooms.map(r => ({ id: r.id, name: r.name, color: r.color, height: r.height, ceiling: (r as { ceiling?: unknown }).ceiling }))}
                  onApply={applyRoomHeights}
                  onCeiling={applyRoomCeiling}
                  onClose={() => setHeightsOpen(false)}
                  saving={savingHeights}
                />
              )}
              {showHideOpen && (
                <VisibilityPanel
                  groups={visRows.groups}
                  types={visRows.types}
                  hidden={hidden}
                  hasKitchen={kitchen.runs.length > 0}
                  hiddenPieces={placedFurniture.filter(f => hidden.items.includes(f.id)).map(f => ({ id: f.id, name: f.name }))}
                  onGroup={g => changeHidden(toggleGroup(hidden, g))}
                  onType={t => changeHidden(toggleType(hidden, t))}
                  onKitchen={() => changeHidden(toggleKitchenHidden(hidden))}
                  onPiece={id => changeHidden(toggleItem(hidden, id))}
                  onShowAll={() => changeHidden(EMPTY_HIDDEN)}
                  onClose={() => setShowHideOpen(false)}
                />
              )}
              {lightPanelOpen && (
                <div className="mb-2 w-[214px] rounded-[12px] bg-black/70 backdrop-blur-sm p-3.5 text-white">
                  {/* Time of day: sun angle and colour, sky, and lamps, all at
                       once. Night switches every lamp on. */}
                  <div className="mb-3 grid grid-cols-3 gap-1 rounded-[8px] bg-white/10 p-0.5">
                    {(["day", "sunset", "night"] as const).map(t => {
                      const active = (lighting.timeOfDay ?? "day") === t;
                      return (
                        <button
                          key={t}
                          onClick={() => setLighting(l => ({ ...l, timeOfDay: t }))}
                          className={`rounded-[6px] py-1 text-[11px] font-medium transition-colors ${
                            active ? "bg-white text-[#0a0a0a]" : "text-white/70 hover:text-white"
                          }`}
                        >
                          {t === "day" ? "Day" : t === "sunset" ? "Sunset" : "Night"}
                        </button>
                      );
                    })}
                  </div>
                  <label className="block text-[11px] text-white/70">
                    Brightness
                    <input
                      type="range" min={0.3} max={2} step={0.05}
                      value={lighting.brightness}
                      onChange={e => setLighting(l =>
                        ({ ...l, brightness: Number(e.target.value) }))}
                      className="mt-1.5 w-full accent-[#c7de7d]"
                    />
                  </label>
                  <label className="mt-3 block text-[11px] text-white/70">
                    Warmth
                    <input
                      type="range" min={0} max={1} step={0.05}
                      value={lighting.warmth}
                      onChange={e => setLighting(l =>
                        ({ ...l, warmth: Number(e.target.value) }))}
                      className="mt-1.5 w-full accent-[#c7de7d]"
                    />
                    <span className="mt-0.5 flex justify-between text-[10px] text-white/45">
                      <span>Daylight</span><span>Tungsten</span>
                    </span>
                  </label>
                  <button
                    onClick={() => setLighting(DEFAULT_LIGHTING)}
                    className="mt-3 w-full rounded-[7px] border border-white/20 py-1.5 text-[11px] text-white/70 hover:bg-white/10"
                  >
                    Reset
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setLightPanelOpen(o => !o)}
                  title="Lighting"
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    lightPanelOpen
                      ? "bg-white text-[#0a0a0a]"
                      : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <Sun size={13} />Lighting
                </button>
                <button
                  onClick={() => setShowDimensions(v => !v)}
                  title="Room areas and distances to the walls"
                  aria-pressed={showDimensions}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    showDimensions
                      ? "bg-white text-[#0a0a0a]"
                      : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <Ruler size={13} />Dimensions
                </button>
                <button
                  onClick={toggleEditOpenings}
                  title="Move, add, resize or remove doors and windows"
                  aria-pressed={editOpenings}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    editOpenings
                      ? "bg-white text-[#0a0a0a]"
                      : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <DoorOpen size={13} />Doors &amp; windows
                </button>
                <button
                  onClick={toggleKitchen}
                  title="Build a kitchen: cabinets, sink, cooktop, oven and fridge along a wall"
                  aria-pressed={kitchenEdit}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    kitchenEdit
                      ? "bg-white text-[#0a0a0a]"
                      : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <CookingPot size={13} />Kitchen
                </button>
                <button
                  onClick={() => setHeightsOpen(o => !o)}
                  title="Ceiling height for one room or several"
                  aria-pressed={heightsOpen}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    heightsOpen ? "bg-white text-[#0a0a0a]" : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <ArrowUpDown size={13} />Heights
                </button>
                <button
                  onClick={() => setShowHideOpen(o => !o)}
                  title="Show or hide lighting, furniture types, the kitchen or single pieces"
                  aria-pressed={showHideOpen}
                  className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
                    showHideOpen ? "bg-white text-[#0a0a0a]" : "bg-black/50 text-white/80 hover:text-white"
                  }`}
                >
                  <Eye size={13} />Show / hide
                  {!nothingHidden(hidden) && <span className="h-1.5 w-1.5 rounded-full bg-[#c7de7d]" aria-label="some things are hidden" />}
                </button>
                <ControlsHelp mode={pathTracing ? "rendered" : cameraView === "inside" ? "inside" : "orbit"} />
              </div>
            </div>
          )}

          {/* Camera view presets — hidden while a walkthrough is playing */}
          {viewMode === "3d" && !(walkthroughActive && !walkthroughPaused) && (
            <div className="absolute bottom-5 right-5 z-10 flex items-center gap-0.5 bg-black/50 backdrop-blur-sm rounded-full p-1">
              {(["default", "top", "front", "inside"] as CameraViewPreset[]).map(v => (
                <button
                  key={v}
                  onClick={() => handleCameraView(v)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors ${
                    cameraView === v
                      ? "bg-white text-[#0a0a0a]"
                      : "text-white/75 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {v === "default" ? "3D" : v === "top" ? "Top" : v === "front" ? "Front" : "Inside"}
                </button>
              ))}
            </div>
          )}

          {/* Rendered walkthrough — the real scene, traced, still walkable.
               Sits directly above "Render view": one produces a picture, the
               other a place to move around in, and they are easy to confuse
               if they are not adjacent and clearly named. */}
          {viewMode === "3d" && rendererBackend === "webgl" && !(walkthroughActive && !walkthroughPaused) && (
            <button
              onClick={() => setPathTracing(v => !v)}
              title={pathTracing
                ? "Back to the editable view"
                : "Render the whole scene and walk through it"}
              className={`absolute bottom-[112px] right-5 z-10 flex items-center gap-2 pl-3.5 pr-4 py-2 rounded-full text-[12px] font-medium shadow-[0_4px_12px_rgba(0,0,0,0.25)] transition-colors ${
                pathTracing
                  ? "bg-white text-[#0a0a0a] hover:bg-white/90"
                  : "bg-[#c7de7d] text-[#003832] hover:bg-[#b8d268]"
              }`}
            >
              {pathTracing
                ? <><X size={14} />Exit rendered view</>
                : <><Sparkles size={14} />Rendered walkthrough</>}
            </button>
          )}

          {/* Progress. The first seconds look broken without it: the BVH build
               freezes briefly, then the image arrives noisy and cleans up. */}
          {viewMode === "3d" && pathTracing && ptStats && (
            <div className="absolute bottom-[158px] right-5 z-10 flex items-center gap-2 pl-3 pr-3.5 py-1.5 rounded-full bg-black/60 backdrop-blur-sm text-white text-[11px]">
              {ptStats.error ? (
                <span className="text-[#ffc9c0]">{ptStats.error}</span>
              ) : ptStats.preparing ? (
                <><Loader2 size={12} className="animate-spin" />Preparing the scene…</>
              ) : ptStats.samples < 200 ? (
                <><Loader2 size={12} className="animate-spin" />Refining · {ptStats.samples}</>
              ) : (
                <><Check size={12} className="text-[#c7de7d]" />Fully rendered</>
              )}
            </div>
          )}

          {/* Render this view — photorealistic image of exactly what's framed.
               Hidden while tracing: capturing the canvas mid-trace would send
               a noisy frame to the model. */}
          {viewMode === "3d" && !pathTracing && !(walkthroughActive && !walkthroughPaused) && (
            <button
              onClick={() => handleSceneRender("")}
              disabled={isGeneratingRender}
              title="A quick AI-styled image of this view. For an exact image of your design, use Photo render."
              className="absolute bottom-[68px] right-5 z-10 flex items-center gap-2 pl-3.5 pr-4 py-2 rounded-full bg-[#004643] hover:bg-[#003633] disabled:opacity-70 text-white text-[12px] font-medium shadow-[0_4px_12px_rgba(0,0,0,0.25)] transition-colors"
            >
              {isGeneratingRender
                ? <><Loader2 size={14} className="animate-spin" />Rendering…</>
                : <><Camera size={14} />AI render</>}
            </button>
          )}

          {/* Photo render — the exact scene, path-traced on the GPU server.
               Stays mounted (only hidden) while tracing or walking, so a
               render in progress keeps its status. */}
          {viewMode === "3d" && (
            <PhotoRenderButton
              // a new project starts fresh (and drops a render being followed)
              key={currentProject?.id ?? "none"}
              className={`absolute bottom-[156px] right-5 z-10 ${pathTracing || (walkthroughActive && !walkthroughPaused) ? "hidden" : ""}`}
              projectId={currentProject?.id}
              exportGlb={() => sceneRef.current?.exportGlb() ?? Promise.resolve(null)}
              renderSpec={q => sceneRef.current?.renderSpec(q) ?? null}
              onReady={r => {
                if (!r.url) return;
                setGeneratedImageUrl(r.url);
                setRenders(prev => [{ url: r.url!, at: Date.now() }, ...prev]);
                setCompareMode(false);
                setViewerUrl(r.url);
              }}
            />
          )}

          {/* 360° tour — one panorama per room, linked into a walk-through */}
          {viewMode === "3d" && (
            <TourButton
              key={`tour-${currentProject?.id ?? "none"}`}
              className={`absolute bottom-[200px] right-5 z-10 ${pathTracing || (walkthroughActive && !walkthroughPaused) ? "hidden" : ""}`}
              projectId={currentProject?.id}
              rooms={rooms.map((r, i) => ({ id: String(r.id), name: r.name || `Room ${i + 1}` }))}
              prepare={async () => {
                // a tour needs what Inside shows: ceilings on, every wall full height
                const before = cameraView;
                if (before !== "inside") {
                  sceneRef.current?.setCameraView("inside");
                  await new Promise(r => setTimeout(r, 1500));
                }
                return () => { if (before !== "inside") sceneRef.current?.setCameraView(before); };
              }}
              exportGlb={() => sceneRef.current?.exportGlb() ?? Promise.resolve(null)}
              renderSpec={q => sceneRef.current?.renderSpec(q) ?? null}
              tourLayout={ids => sceneRef.current?.tourLayout(ids) ?? null}
            />
          )}

          {/* 2D View */}
          {viewMode === "2d" && (
            <div
              className="flex-1 overflow-hidden relative flex items-center justify-center"
              style={{ backgroundColor: "#e8e8e8" }}
              onClick={() => setSelectedRoomId(null)}
            >
              {/* Room drawing tools */}
              <div
                // sits below the 2D/3D tabs, which are centred at the top;
                // wraps rather than overlapping them on narrow viewports
                className="absolute top-[68px] left-4 right-4 z-20 flex flex-wrap
                           items-center gap-1 bg-white border border-[#e5e5e5]
                           rounded-[18px] p-1 shadow-sm w-fit max-w-[calc(100%-2rem)]"
                onClick={e => e.stopPropagation()}
              >
                <span className="pl-2.5 pr-1 text-[11px] text-[#737373]">Add room</span>
                <button
                  onClick={() => setDrawShape(drawShape === "rect" ? null : "rect")}
                  title="Draw a rectangular room"
                  className={`w-7 h-7 flex items-center justify-center rounded-full transition-colors ${
                    drawShape === "rect"
                      ? "bg-[#004643] text-white"
                      : "text-[#525252] hover:bg-[#f5f5f5]"}`}
                >
                  <Square size={13} />   {/* already imported for walkthrough stop */}
                </button>
                <button
                  onClick={() => setDrawShape(drawShape === "circle" ? null : "circle")}
                  title="Draw a round room"
                  className={`w-7 h-7 flex items-center justify-center rounded-full transition-colors ${
                    drawShape === "circle"
                      ? "bg-[#004643] text-white"
                      : "text-[#525252] hover:bg-[#f5f5f5]"}`}
                >
                  <Circle size={13} />
                </button>
                {drawShape && (
                  <span className="pl-1.5 pr-2.5 text-[11px] text-[#004643] font-medium">
                    drag on the plan
                  </span>
                )}

                <span className="w-px h-5 bg-[#e5e5e5] mx-1" />

                <button
                  onClick={() => {
                    setEditWalls(v => !v);
                    setDrawShape(null);
                    setSelectedWallIndex(null);
                  }}
                  title="Edit walls"
                  className={`flex items-center gap-1.5 pl-2 pr-3 h-7 rounded-full text-[11px] font-medium transition-colors ${
                    editWalls
                      ? "bg-[#004643] text-white"
                      : "text-[#525252] hover:bg-[#f5f5f5]"}`}
                >
                  <Ruler size={13} />Walls
                </button>

                {editWalls && selectedWallIndex !== null && (
                  <button
                    onClick={() => handleWallDelete(selectedWallIndex)}
                    title="Delete this wall"
                    className="flex items-center gap-1.5 pl-2 pr-3 h-7 rounded-full
                               text-[11px] font-medium text-[#b91c1c] hover:bg-[#fef2f2]"
                  >
                    <Trash2 size={13} />Delete
                  </button>
                )}

                {editWalls && (
                  <span className="pl-1 pr-2.5 text-[11px] text-[#737373]">
                    {selectedWallIndex !== null
                      ? "drag the handles"
                      : "click a wall, or drag on empty space to add one"}
                  </span>
                )}

                {savingWalls && (
                  <Loader2 size={13} className="mr-2 animate-spin text-[#004643]" />
                )}
                {savingRoom && (
                  <Loader2 size={13} className="mr-2 animate-spin text-[#004643]" />
                )}
              </div>

              <div style={{ transform: `scale(${zoom / 100})` }} className="transition-transform duration-100 origin-center">
                <div
                  className="bg-white border border-[#d4d4d4] rounded-[12px] shadow-lg relative overflow-hidden flex items-center justify-center"
                  style={{ width: 720, height: 560 }}
                  onClick={e => e.stopPropagation()}
                >
                  {floorPlanUrl ? (
                    <>
                      {/* True-shape SVG polygon overlay: polygons render inside
                          the SAME viewBox as the image, so alignment is
                          guaranteed at any zoom or container size. */}
                      <div
                        style={
                          imageSize && imageSize.width > 0 && imageSize.height > 0
                            ? (() => {
                                const containerW = 680, containerH = 520;
                                const imgRatio = imageSize.width / imageSize.height;
                                const boxRatio = containerW / containerH;
                                return imgRatio > boxRatio
                                  ? { width: containerW }
                                  : { width: containerH * imgRatio };
                              })()
                            : { width: 680 }
                        }
                      >
                        {mounted && (
                          <FloorplanPolygonOverlay
                            imageUrl={floorPlanUrl}
                            rooms={rooms}
                            selectedRoomId={selectedRoomId}
                            onRoomClick={(id) =>
                              setSelectedRoomId(selectedRoomId === id ? null : id)
                            }
                            drawShape={drawShape}
                            onDrawComplete={handleDrawComplete}
                            editWalls={editWalls}
                            walls={rfWalls as any}
                            onWallChange={handleWallChange as any}
                            onWallCommit={commitWalls}
                            onWallAdd={handleWallAdd as any}
                            onWallDelete={handleWallDelete}
                            selectedWallIndex={selectedWallIndex}
                            onWallSelect={setSelectedWallIndex}
                            frame={planFrame}
                          />
                        )}
                      </div>

                      {loadingRooms && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80">
                          <Loader2 size={22} className="animate-spin text-[#004643]" />
                          <span className="text-sm text-gray-500">Analysing floor plan…</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 text-gray-300 select-none">
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect width="18" height="18" x="3" y="3" rx="2"/>
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                      </svg>
                      <span className="text-sm font-medium">No Floor Plan Uploaded</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Zoom controls */}
              <div className="absolute bottom-5 right-5 z-10 flex items-center gap-1 bg-white border border-[#e8eceb] rounded-[10px] shadow-sm px-3 py-2">
                <button onClick={() => setZoom(z => Math.max(25, z - 10))} className="w-8 h-8 flex items-center justify-center rounded hover:bg-[#f5f7f6]"><Minus size={15} /></button>
                <span className="text-[13px] font-medium w-[44px] text-center">{zoom}%</span>
                <button onClick={() => setZoom(z => Math.min(200, z + 10))} className="w-8 h-8 flex items-center justify-center rounded hover:bg-[#f5f7f6]"><Plus size={15} /></button>
                <div className="w-px h-5 bg-[#e8eceb] mx-1" />
                <button onClick={() => setZoom(100)} className="w-8 h-8 flex items-center justify-center rounded hover:bg-[#f5f7f6]"><RotateCcw size={14} /></button>
              </div>
            </div>
          )}

          {/* 3D View */}
          {viewMode === "3d" && (
            <div className="flex-1 overflow-hidden">
              {mounted && (
                <ThreeSceneV2
                  ref={sceneRef}
                  focusNonce={focusNonce}
                  roomWidthCm={roomDimensionsCm.width}
                  roomDepthCm={roomDimensionsCm.depth}
                  visualScale={roomDimensionsCm.visualScale}
                  rooms={rooms}
                  rfWalls={rfWalls}
                  openings={openings}
                  furniture={visibleFurniture}
                  onFurnitureSelect={(id) => {
                    setSelectedFurnitureId(id);
                    if (id) { setSelectedWall(null); setSelectedDoor(null); setSelectedFloorRoomId(null); }
                  }}
                  onFurnitureMove={handleFurnitureMove}
                  onWallHandleDrag={handleWallHandleDrag}
                  openingEdit={cameraView === "inside" ? null : sceneOpeningEdit}
                  ghosts={arrayGhosts}
                  kitchen={sceneKitchen}
                  showDimensions={showDimensions}
                  onFurnitureToggleLight={(id) => setPlacedFurniture(prev => prev.map(f =>
                    f.id === id ? { ...f, lightLevel: (f.lightLevel ?? 1) > 0 ? 0 : 1 } : f))}
                  onFurnitureRotate={handleFurnitureRotate}
                  selectedFurnitureId={selectedFurnitureId}
                  wallColors={wallColors}
                  wallSurfaces={wallSurfaces}
                  wallPanels={wallPanels}
                  floorSurfaces={floorSurfaces}
                  selectedFloorRoomId={selectedFloorRoomId}
                  onFloorSelect={(id) => {
                    setSelectedFloorRoomId(id);
                    if (id) {
                      setSelectedFurnitureId(null);
                      setSelectedWall(null);
                      setSelectedDoor(null);
                      setRightTab("edit");
                    }
                  }}
                  doorFinishes={doorFinishes}
                  onDoorKeys={setDoorKeys}
                  selectedDoorKey={selectedDoor}
                  onDoorSelect={(key) => {
                    setSelectedDoor(key);
                    if (key) {
                      setSelectedFurnitureId(null);
                      setSelectedWall(null);
                      setSelectedFloorRoomId(null);
                      setRightTab("edit");
                    }
                  }}
                  selectedWallSide={selectedWall ? wallKeyOf(selectedWall) : null}
                  onWallSelect={(sel) => {
                    setSelectedWall(sel);
                    if (sel) { setSelectedFurnitureId(null); setSelectedDoor(null); setSelectedFloorRoomId(null); setRightTab("edit"); }
                  }}
                  lighting={lighting}
                  pathTracing={pathTracing}
                  onPathTracerStats={setPtStats}
                  walkthroughActive={walkthroughActive}
                  walkthroughPaused={walkthroughPaused}
                  onWalkthroughProgress={(prog, info) => {
                    setWalkthroughProgress(prog);
                    if (info?.statusText) setWalkthroughStatusText(info.statusText);
                  }}
                />
              )}
            </div>
          )}
        </main>

        {/* Right Panel */}
        <aside className="shrink-0 bg-white flex flex-col overflow-hidden rounded-[16px] border border-[#e5e5e5] shadow-[0_12px_24px_-4px_rgba(0,0,0,0.06)]" style={{ width: 280 }}>
          <div className="flex items-center px-3 pt-3 pb-2">
            <div className="flex bg-[#f5f5f5] rounded-full p-[3px] flex-1">
              {(["elements", "edit"] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setRightTab(tab)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-[5.5px] rounded-full text-[12px] font-medium transition-all ${
                    rightTab === tab ? "bg-white text-[#0a0a0a] shadow-sm" : "text-[#737373] hover:text-[#0a0a0a]"
                  }`}
                >
                  {tab === "elements" ? <><Sofa size={13} /><span>Elements</span></> : <><SlidersHorizontal size={13} /><span>Edit</span></>}
                </button>
              ))}
            </div>
          </div>

          {rightTab === "elements" ? (
            <div className="flex-1 overflow-hidden px-3 pb-3">
              {viewMode === "3d" ? (
                <FurnitureLibrary
                  onQuickAdd={(cat) => {
                    // a wall mount goes on the wall nearest the middle of the view
                    if (cat.mountType === "wall") {
                      const placed = sceneRef.current?.wallPlacementFromNdc(0, 0, {
                        w: cat.size.w, d: cat.size.d, h: cat.size.h, mountHeight: cat.mountHeight,
                      }, true);
                      if (placed) addFurniture(cat, placed.position, placed.rotation);
                      return;
                    }
                    addFurniture(cat, [0, 0, 0]);
                  }}
                />
              ) : (
                <div className="flex flex-col items-center py-6 gap-2 text-center">
                  <p className="text-[11px] text-[#a3a3a3]">Switch to 3D view to place furniture</p>
                  <button onClick={() => setViewMode("3d")} className="px-4 py-2 bg-[#003832] text-white text-[11px] font-medium rounded-full hover:bg-[#004643] transition-colors">Switch to 3D →</button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto scrollbar-hide px-3 py-4">
              {viewMode === "2d" && selectedRoom ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <input
                      value={selectedRoom.name}
                      onChange={e => setRooms(prev => prev.map(r =>
                        r.id === selectedRoom.id ? { ...r, name: e.target.value } : r))}
                      onBlur={() => currentProject?.id && saveRooms(currentProject.id, rooms as any)
                        .catch(err => console.error("Failed to save room name:", err))}
                      className="w-full text-[13px] font-semibold text-[#0a0a0a] bg-transparent
                                 border-b border-transparent hover:border-[#e5e5e5]
                                 focus:border-[#004643] focus:outline-none pb-0.5"
                    />
                    <p className="text-[11px] text-[#a3a3a3] mt-1">
                      Measurements detected from the plan. Correct them if they're wrong —
                      everything else scales from these.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-[#737373] tracking-[0.06em] uppercase">Width (m)</span>
                      <input
                        type="number" min="0.5" step="0.1"
                        value={dimDraft?.w ?? ""}
                        onChange={e => setDimDraft(d => ({ w: e.target.value, l: d?.l ?? "" }))}
                        className="px-2.5 py-2 border border-[#e5e5e5] rounded-[8px] text-[13px]
                                   focus:outline-none focus:ring-2 focus:ring-[#c7de7d]"
                        placeholder="—"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-[#737373] tracking-[0.06em] uppercase">Length (m)</span>
                      <input
                        type="number" min="0.5" step="0.1"
                        value={dimDraft?.l ?? ""}
                        onChange={e => setDimDraft(d => ({ w: d?.w ?? "", l: e.target.value }))}
                        className="px-2.5 py-2 border border-[#e5e5e5] rounded-[8px] text-[13px]
                                   focus:outline-none focus:ring-2 focus:ring-[#c7de7d]"
                        placeholder="—"
                      />
                    </label>
                  </div>

                  <label className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-[#737373] tracking-[0.06em] uppercase">Ceiling height (m)</span>
                    <input
                      key={`${selectedRoom.id}-${selectedRoom.height ?? ""}`}
                      type="number" min={MIN_CEILING_M} max={MAX_CEILING_M} step="0.05"
                      defaultValue={(cleanCeiling(selectedRoom.height) ?? DEFAULT_CEILING_M).toFixed(2)}
                      onBlur={e => {
                        const v = cleanCeiling(e.currentTarget.value);
                        if (v && v !== cleanCeiling(selectedRoom.height)) applyRoomHeights([selectedRoom.id], v);
                        else e.currentTarget.value = (cleanCeiling(selectedRoom.height) ?? DEFAULT_CEILING_M).toFixed(2);
                      }}
                      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
                      className="w-[84px] px-2.5 py-1.5 border border-[#e5e5e5] rounded-[8px] text-[13px] text-right
                                 focus:outline-none focus:ring-2 focus:ring-[#c7de7d]"
                    />
                  </label>

                  {dimDraft && parseFloat(dimDraft.w) > 0 && parseFloat(dimDraft.l) > 0 && (
                    <p className="text-[11px] text-[#737373]">
                      Floor area ≈ {(parseFloat(dimDraft.w) * parseFloat(dimDraft.l)).toFixed(1)} m²
                    </p>
                  )}

                  <button
                    onClick={saveRoomDimensions}
                    disabled={
                      savingDims || !dimDraft ||
                      !(parseFloat(dimDraft.w) > 0) || !(parseFloat(dimDraft.l) > 0) ||
                      (parseFloat(dimDraft.w) === selectedRoom.width &&
                       parseFloat(dimDraft.l) === selectedRoom.length)
                    }
                    className="w-full py-2 rounded-[8px] bg-[#004643] hover:bg-[#003633] text-white
                               text-[12px] font-medium disabled:opacity-40"
                  >
                    {savingDims ? "Saving…" : "Save measurements"}
                  </button>

                  <p className="text-[10.5px] text-[#a3a3a3] leading-[1.5]">
                    Changing a room's size rescales the plan, so furniture may be
                    repositioned to stay inside the walls.
                  </p>
                </div>
              ) : selectedFurniture ? (
                <>
                  {arraySource && arrayPlan && (
                    <ArrayPanel
                      name={arraySource.name}
                      config={arrayCfg}
                      onChange={setArrayCfg}
                      tables={arrayTables.map(t => ({ id: t.id, name: t.name }))}
                      summary={{ total: arrayPlan.results.length, blocked: arrayPlan.results.filter(r => r.problem).length }}
                      onApply={applyArray}
                      onClose={() => setArrayItemId(null)}
                    />
                  )}
                  <FurnitureInspector
                    item={selectedFurniture}
                    onChange={patchSelected}
                    onDelete={handleDelete}
                    onUseProduct={swapInProduct}
                    onArray={() => setArrayItemId(selectedFurniture.id)}
                    onHide={() => changeHidden(toggleItem(hidden, selectedFurniture.id))}
                  />
                </>
              ) : selectedFloorRoomId ? (() => {
                const room = rooms.find(r => r.id === selectedFloorRoomId);
                const options = floorSurfaceOptions();
                const current = floorSurfaces[selectedFloorRoomId];
                return (
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="text-[13px] font-semibold text-[#0a0a0a]">Floor finish</p>
                      <p className="text-[11px] text-[#a3a3a3] mt-0.5">
                        {room?.name ?? "This room"} — only this room changes.
                      </p>
                    </div>

                    {options.length === 0 ? (
                      <p className="text-[11px] text-[#a3a3a3] py-4 text-center">
                        No floor surfaces installed yet. Wall finishes are not
                        offered here — slats and plaster read wrong underfoot.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        {options.map(sf => {
                          const active = current === sf.id;
                          return (
                            <button
                              key={sf.id}
                              onClick={() => setFloorSurfaces(prev =>
                                ({ ...prev, [selectedFloorRoomId]: sf.id }))}
                              className={`rounded-[8px] overflow-hidden border text-left transition hover:shadow-sm ${
                                active ? "border-[#004643] ring-2 ring-[#c7de7d]" : "border-[#e5e5e5]"
                              }`}
                              title={sf.name}
                            >
                              <div className="aspect-square bg-[#fafafa]">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={sf.thumbnail ?? sf.map} alt={sf.name}
                                     className="w-full h-full object-cover" loading="lazy" />
                              </div>
                              <p className="px-1.5 py-1 text-[9.5px] font-medium text-[#525252] truncate">
                                {sf.name}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {current && (
                      <div className="flex flex-col gap-2">
                        <button
                          onClick={() => setFloorSurfaces(prev => {
                            const next = { ...prev };
                            // One finish through the whole plan is what most
                            // real homes have, and setting it room by room is
                            // tedious enough that people give up halfway.
                            for (const r of rooms) next[r.id] = current;
                            return next;
                          })}
                          className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#525252] hover:bg-[#fafafa]"
                        >
                          Apply to all rooms{rooms.length > 1 ? ` (${rooms.length})` : ""}
                        </button>
                        <button
                          onClick={() => setFloorSurfaces(prev => {
                            const next = { ...prev };
                            delete next[selectedFloorRoomId];
                            return next;
                          })}
                          className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#b91c1c] hover:bg-[#fef2f2]"
                        >
                          Remove finish
                        </button>
                      </div>
                    )}
                  </div>
                );
              })() : selectedDoor ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <p className="text-[13px] font-semibold text-[#0a0a0a]">Door finish</p>
                    <p className="text-[11px] text-[#a3a3a3] mt-0.5">
                      Choose the wood for this door.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {DOOR_FINISHES.map(f => {
                      const active = doorFinishes[selectedDoor] === f.id;
                      return (
                        <button
                          key={f.id}
                          onClick={() => setDoorFinishes(prev => ({ ...prev, [selectedDoor]: f.id }))}
                          className={`rounded-[8px] overflow-hidden border text-left transition hover:shadow-sm ${
                            active ? "border-[#004643] ring-2 ring-[#c7de7d]" : "border-[#e5e5e5]"
                          }`}
                          title={f.name}
                        >
                          <div className="aspect-[2/3] bg-[#fafafa]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={f.thumbnail ?? f.map} alt={f.name}
                                 className="w-full h-full object-cover" loading="lazy" />
                          </div>
                          <p className="px-1.5 py-1 text-[9.5px] font-medium text-[#525252] truncate">
                            {f.name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => {
                        const v = doorFinishes[selectedDoor];
                        if (!v) return;
                        // use the keys the scene reported — rebuilding them
                        // here is what previously made this silently no-op
                        const all: Record<string, string> = { ...doorFinishes };
                        for (const k of doorKeys) all[k] = v;
                        setDoorFinishes(all);
                      }}
                      disabled={!doorFinishes[selectedDoor]}
                      className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#525252] hover:bg-[#fafafa] disabled:opacity-40"
                    >
                      Apply to all doors{doorKeys.length > 1 ? ` (${doorKeys.length})` : ""}
                    </button>
                    <button
                      onClick={() => setDoorFinishes(prev => {
                        const next = { ...prev };
                        delete next[selectedDoor];
                        return next;
                      })}
                      disabled={!doorFinishes[selectedDoor]}
                      className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-40"
                    >
                      Reset this door
                    </button>
                  </div>
                </div>
              ) : selectedWall ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <p className="text-[13px] font-semibold text-[#0a0a0a]">Wall finish</p>
                    <p className="text-[11px] text-[#a3a3a3] mt-0.5">
                      Wall {selectedWall.key} · {selectedWall.side === "A" ? "side 1" : "side 2"} — only this side changes.
                    </p>
                  </div>

                  {selectedWallSize && (
                    <WallSizeFields
                      lengthCm={selectedWallSize.lengthCm}
                      thicknessCm={selectedWallSize.thicknessCm}
                      onLength={setSelectedWallLength}
                      onThickness={setSelectedWallThickness}
                    />
                  )}

                  {/* Paint | Surface */}
                  <div className="flex gap-1 p-1 bg-[#f5f5f5] rounded-[10px]">
                    {(["paint", "surface", "panelling"] as const).map(t => (
                      <button
                        key={t}
                        onClick={() => setWallTab(t)}
                        className={`flex-1 py-1.5 rounded-[7px] text-[11px] font-medium transition-colors ${
                          wallTab === t ? "bg-white text-[#0a0a0a] shadow-sm" : "text-[#737373] hover:text-[#0a0a0a]"
                        }`}
                      >
                        {t === "paint" ? "Paint" : t === "surface" ? "Surface" : "Panelling"}
                      </button>
                    ))}
                  </div>

                  {wallTab === "panelling" ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-[11px] text-[#737373]">Mouldings and panels on this side of the wall. They take the wall&apos;s paint colour.</p>
                      {([{ id: null, label: "None" }, ...PANEL_STYLES] as { id: PanelStyle | null; label: string }[]).map(ps => {
                        const key = `${selectedWall.key}:${selectedWall.side}`;
                        const on = (wallPanels[key]?.style ?? null) === ps.id;
                        return (
                          <button key={ps.id ?? "none"}
                            onClick={() => setWallPanels(prev => {
                              const next = { ...prev };
                              if (ps.id) next[key] = { style: ps.id }; else delete next[key];
                              return next;
                            })}
                            className={`flex items-center justify-between rounded-[8px] border px-3 py-2 text-left text-[12px] transition ${
                              on ? "border-[#004643] bg-[#f0f7f6] text-[#004643]" : "border-[#e5e5e5] text-[#404040] hover:border-[#d4d4d4]"
                            }`}>
                            <span>{ps.label}</span>
                            {on && <Check size={13} />}
                          </button>
                        );
                      })}
                    </div>
                  ) : wallTab === "surface" ? (
                    <div className="flex flex-col gap-3">
                      {WALL_SURFACES.length === 0 ? (
                        <p className="text-[11px] text-[#a3a3a3] py-4 text-center">
                          No surfaces installed yet.
                        </p>
                      ) : (
                        <>
                          <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
                            {(["all", ...activeSurfaceCategories()] as const).map(c => (
                              <button
                                key={c}
                                onClick={() => setSurfaceCat(c as SurfaceCategory | "all")}
                                className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-medium border transition ${
                                  surfaceCat === c
                                    ? "bg-[#004643] text-white border-[#004643]"
                                    : "bg-white text-[#525252] border-[#e5e5e5] hover:border-[#d4d4d4]"
                                }`}
                              >
                                {c === "all" ? "All" : SURFACE_CATEGORY_LABELS[c as SurfaceCategory]}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {WALL_SURFACES
                              .filter(s => surfaceCat === "all" || s.category === surfaceCat)
                              .map(s => {
                                const active = wallSurfaces[wallKeyOf(selectedWall)] === s.id;
                                return (
                                  <button
                                    key={s.id}
                                    onClick={() => setWallSurfaces(prev => ({ ...prev, [wallKeyOf(selectedWall)]: s.id }))}
                                    className={`rounded-[8px] overflow-hidden border text-left transition hover:shadow-sm ${
                                      active ? "border-[#004643] ring-2 ring-[#c7de7d]" : "border-[#e5e5e5]"
                                    }`}
                                    title={s.name}
                                  >
                                    <div className="aspect-square bg-[#fafafa]">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img src={s.thumbnail ?? s.map} alt={s.name}
                                           className="w-full h-full object-cover" loading="lazy" />
                                    </div>
                                    <p className="px-1.5 py-1 text-[9.5px] font-medium text-[#525252] truncate">
                                      {s.name}
                                    </p>
                                  </button>
                                );
                              })}
                          </div>
                        </>
                      )}
                      {wallSurfaces[wallKeyOf(selectedWall)] && (
                        <div className="flex flex-col gap-2">
                          <button
                            onClick={() => {
                              const v = wallSurfaces[wallKeyOf(selectedWall)];
                              setWallSurfaces(prev => ({
                                ...prev,
                                [`${selectedWall.key}:A`]: v,
                                [`${selectedWall.key}:B`]: v,
                              }));
                            }}
                            className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#525252] hover:bg-[#fafafa]"
                          >
                            Apply to both sides
                          </button>
                          <button
                            onClick={() => setWallSurfaces(prev => {
                              const next = { ...prev };
                              delete next[wallKeyOf(selectedWall)];
                              return next;
                            })}
                            className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#b91c1c] hover:bg-[#fef2f2]"
                          >
                            Remove surface
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                  <>
                  {wallSurfaces[wallKeyOf(selectedWall)] && (
                    <p className="text-[11px] text-[#a3a3a3] -mb-1">
                      This side has a surface applied — remove it to see paint.
                    </p>
                  )}
                  <div className="grid grid-cols-6 gap-2">
                    {WALL_PAINTS.map(c => {
                      const active = wallColors[wallKeyOf(selectedWall)] === c;
                      return (
                        <button
                          key={c}
                          onClick={() => setWallColors(prev => ({ ...prev, [wallKeyOf(selectedWall)]: c }))}
                          className={`w-full aspect-square rounded-[8px] border transition-transform hover:scale-105 ${
                            active ? "border-[#004643] ring-2 ring-[#c7de7d]" : "border-black/10"
                          }`}
                          style={{ backgroundColor: c }}
                          title={c}
                        />
                      );
                    })}
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-[#525252]">
                    Custom colour
                    <input
                      type="color"
                      value={wallColors[wallKeyOf(selectedWall)] ?? "#f2f0ec"}
                      onChange={(e) => {
                        const v = e.target.value;
                        setWallColors(prev => ({ ...prev, [wallKeyOf(selectedWall)]: v }));
                      }}
                      className="w-[42px] h-[26px] rounded cursor-pointer border border-[#e5e5e5] bg-white"
                    />
                  </label>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => {
                        const v = wallColors[wallKeyOf(selectedWall)];
                        if (!v) return;
                        setWallColors(prev => ({
                          ...prev,
                          [`${selectedWall.key}:A`]: v,
                          [`${selectedWall.key}:B`]: v,
                        }));
                      }}
                      className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#525252] hover:bg-[#fafafa]"
                    >
                      Apply to both sides
                    </button>
                    <button
                      onClick={() => setWallColors(prev => {
                        const next = { ...prev };
                        delete next[wallKeyOf(selectedWall)];
                        return next;
                      })}
                      className="w-full py-2 rounded-[8px] border border-[#e5e5e5] text-[11px] font-medium text-[#b91c1c] hover:bg-[#fef2f2]"
                    >
                      Reset this side
                    </button>
                  </div>
                  </>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full gap-2 text-center py-10">
                  <Sofa size={28} className="text-[#d4d4d4]" />
                  <p className="text-[12px] font-semibold text-[#525252]">Nothing selected</p>
                  <p className="text-[11px] text-[#a3a3a3]">
                    {viewMode === "2d"
                      ? "Click a room in the floor plan to edit its measurements"
                      : "Click a furniture item, wall, door or floor in the 3D scene to edit it"}
                  </p>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* ── Render viewer ── */}
      {viewerUrl && (() => {
        const entry = renders.find(r => r.url === viewerUrl);
        const canCompare = !!entry?.source;
        return (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
            <div className="absolute inset-0 bg-black/80" onClick={() => setViewerUrl(null)} />
            <div className="relative z-10 flex flex-col items-center gap-3 max-h-full">
              <div className="relative rounded-[14px] overflow-hidden shadow-2xl bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={compareMode && entry?.source ? entry.source : viewerUrl}
                  alt="Render"
                  className="max-h-[76vh] max-w-[86vw] object-contain block"
                />
                {compareMode && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-medium">
                    3D scene
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {canCompare && (
                  <button
                    onMouseDown={() => setCompareMode(true)}
                    onMouseUp={() => setCompareMode(false)}
                    onMouseLeave={() => setCompareMode(false)}
                    onTouchStart={() => setCompareMode(true)}
                    onTouchEnd={() => setCompareMode(false)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/12 hover:bg-white/20 text-white text-[12px] font-medium backdrop-blur-sm"
                  >
                    <ArrowLeftRight size={13} />Hold to compare
                  </button>
                )}
                <a
                  href={viewerUrl}
                  download={`${(currentProject?.name || "nooi-render").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#0a0a0a] text-[12px] font-medium hover:bg-white/90"
                >
                  <Download size={13} />Download
                </a>
                <button
                  onClick={() => setViewerUrl(null)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/12 hover:bg-white/20 text-white text-[12px] font-medium backdrop-blur-sm"
                >
                  <X size={13} />Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Share modal ── */}
      {shareOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShareOpen(false)} />
          <div className="relative z-10 w-[420px] max-w-[calc(100vw-32px)] bg-white rounded-[16px] shadow-[0_24px_48px_-8px_rgba(0,0,0,0.25)] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[15px] font-semibold text-[#0a0a0a] flex items-center gap-2">
                <Share2 size={16} className="text-[#004643]" />Share design
              </h2>
              <button onClick={() => setShareOpen(false)} className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[#f5f5f5]">
                <X size={15} />
              </button>
            </div>

            {/* toggle row */}
            <div className="flex items-center justify-between py-3 border-b border-[#f0f0f0]">
              <div>
                <p className="text-[13px] font-medium text-[#0a0a0a]">Public link</p>
                <p className="text-[11.5px] text-[#737373] mt-0.5">
                  Anyone with the link can view this design in 3D. They can't edit.
                </p>
              </div>
              <button
                onClick={() => handleToggleShare(!shareEnabled)}
                disabled={shareBusy}
                aria-label="Toggle public link"
                className={`relative w-[42px] h-[24px] rounded-full transition-colors shrink-0 ml-4 ${
                  shareEnabled ? "bg-[#004643]" : "bg-[#d4d4d4]"
                } ${shareBusy ? "opacity-60" : ""}`}
              >
                <span className={`absolute top-[3px] w-[18px] h-[18px] bg-white rounded-full shadow transition-all ${
                  shareEnabled ? "left-[21px]" : "left-[3px]"
                }`} />
              </button>
            </div>

            {/* link row */}
            {shareEnabled && shareUrl && (
              <div className="mt-4 flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-[#fafafa] border border-[#e5e5e5] rounded-[10px] min-w-0">
                  <Link2 size={13} className="shrink-0 text-[#737373]" />
                  <span className="text-[12px] text-[#525252] truncate select-all">{shareUrl}</span>
                </div>
                <button
                  onClick={handleCopyShareUrl}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-[#004643] hover:bg-[#003633] rounded-[10px] text-[12px] font-medium text-white shrink-0"
                >
                  {shareCopied ? <><Check size={13} />Copied</> : "Copy"}
                </button>
              </div>
            )}
            {!shareEnabled && (
              <p className="mt-4 text-[12px] text-[#a3a3a3]">
                Turn on the public link to get a shareable URL.
              </p>
            )}
          </div>
        </div>
      )}

      <style>{`
        .scrollbar-hide::-webkit-scrollbar{display:none}
        .scrollbar-hide{-ms-overflow-style:none;scrollbar-width:none}
      `}</style>
    </div>
  );
}