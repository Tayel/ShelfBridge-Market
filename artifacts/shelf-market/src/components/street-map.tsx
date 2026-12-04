/**
 * A small street map built from OpenStreetMap tiles, with no extra library: drag to move, buttons to zoom, pins
 * that can be clicked, and (for shop owners) a click that places a pin. Tiles come from tile.openstreetmap.org, which
 * sees the visitor's IP address like any image host; the map says so and only loads when someone opens it.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { t, tj } from "@/i18n";

export interface MapPoint { id: string; lat: number; lng: number; label: string; sub?: string; approximate?: boolean }

const TILE = 256;
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
/** Web Mercator: degrees → world pixels at zoom z, and back. */
export function project(lat: number, lng: number, z: number) {
  const n = TILE * 2 ** z, r = (clampLat(lat) * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n] as const;
}
export function unproject(x: number, y: number, z: number) {
  const n = TILE * 2 ** z;
  return [(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, (x / n) * 360 - 180] as const;
}
/** The zoom that fits every point into a box of w×h pixels (with a margin), between 3 and 16. */
export function fitZoom(points: { lat: number; lng: number }[], w: number, h: number) {
  if (points.length < 2) return 15;
  for (let z = 16; z > 3; z--) {
    const xs = points.map((p) => project(p.lat, p.lng, z));
    const dx = Math.max(...xs.map((p) => p[0])) - Math.min(...xs.map((p) => p[0]));
    const dy = Math.max(...xs.map((p) => p[1])) - Math.min(...xs.map((p) => p[1]));
    if (dx < w - 280 && dy < h - 140) return z; // room for the pin labels
  }
  return 3;
}

export function StreetMap({ points, active, onPick, onPlace, height = 420, center: start, testId = "street-map", className = "" }: {
  points: MapPoint[]; active?: string | null; onPick?: (id: string) => void;
  /** When set, a click on the map (not a drag) places a pin there. */
  onPlace?: (lat: number, lng: number) => void;
  height?: number | string; center?: { lat: number; lng: number }; testId?: string; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const key = points.map((p) => `${p.id}:${p.lat}:${p.lng}`).join("|");
  const initial = useMemo(() => {
    const pts = points.length ? points : start ? [start] : [{ lat: 38.7167, lng: -9.1333 }]; // Lisbon by default
    const lat = (Math.max(...pts.map((p) => p.lat)) + Math.min(...pts.map((p) => p.lat))) / 2;
    const lng = (Math.max(...pts.map((p) => p.lng)) + Math.min(...pts.map((p) => p.lng))) / 2;
    return { lat, lng, z: points.length ? fitZoom(points, size.w, size.h) : start ? 16 : 13 };
    // Refit only when the set of points changes, not on every resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, start?.lat, start?.lng]);
  const [view, setView] = useState(initial);
  useEffect(() => setView(initial), [initial]);

  const [cx, cy] = project(view.lat, view.lng, view.z);
  const left = cx - size.w / 2, top = cy - size.h / 2;
  const n = 2 ** view.z;
  const tiles: { x: number; y: number; key: string }[] = [];
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) tiles.push({ x: tx, y: ty, key: `${view.z}/${tx}/${ty}` });
  }

  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const down = (e: RPointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (d.moved) { const [lat, lng] = unproject(d.cx - dx, d.cy - dy, view.z); setView((v) => ({ ...v, lat, lng })); }
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved || !onPlace || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const [lat, lng] = unproject(left + (e.clientX - r.left), top + (e.clientY - r.top), view.z);
    onPlace(Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5);
  };
  const zoom = (by: number) => setView((v) => ({ ...v, z: Math.max(3, Math.min(18, v.z + by)) }));

  return (
    <div ref={box} className={`${className} relative select-none overflow-hidden rounded-[1.75rem] border border-border bg-muted ${onPlace ? "cursor-crosshair" : "cursor-grab"}`} style={{ height, touchAction: "none" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} data-testid={testId} role="application" aria-label={t("Street map")} dir="ltr">
      {tiles.map((t) => (
        <img key={t.key} alt="" draggable={false} loading="lazy" className="pointer-events-none absolute max-w-none" width={TILE} height={TILE}
          style={{ left: t.x * TILE - left, top: t.y * TILE - top }} src={TILE_URL.replace("{z}", String(view.z)).replace("{x}", String(((t.x % n) + n) % n)).replace("{y}", String(t.y))} />
      ))}
      {points.map((p) => {
        const [x, y] = project(p.lat, p.lng, view.z);
        const on = active === p.id;
        return (
          <button key={p.id} type="button" onClick={() => onPick?.(p.id)} data-testid={`map-pin-${p.id}`} title={p.approximate ? t("{name}: approximate location", { name: p.label }) : p.label}
            className={`absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border-2 px-3 py-1 text-xs font-bold shadow-md transition ${on ? "z-10 border-foreground bg-foreground text-background" : "border-background bg-background text-foreground"} ${p.approximate ? "border-dashed opacity-80" : ""}`}
            style={{ left: x - left, top: y - top }}>
            {p.label}{p.sub && <span className="ml-1 font-normal opacity-70">{p.sub}</span>}
          </button>
        );
      })}
      <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow">
        <button type="button" onClick={() => zoom(1)} className="p-2 hover:bg-muted" aria-label={t("Zoom in")} data-testid="button-map-zoom-in"><Plus className="h-4 w-4" /></button>
        <button type="button" onClick={() => zoom(-1)} className="border-t border-border p-2 hover:bg-muted" aria-label={t("Zoom out")} data-testid="button-map-zoom-out"><Minus className="h-4 w-4" /></button>
      </div>
      <p className="absolute bottom-0 right-0 rounded-tl-lg bg-background/85 px-2 py-0.5 text-[10px] text-muted-foreground">
        <span dir="auto">{tj("© {osm} contributors · map images load from openstreetmap.org", { osm: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap</a> })}</span>
      </p>
    </div>
  );
}
