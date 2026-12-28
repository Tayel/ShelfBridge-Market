import { useEffect, useRef } from "react";
import type { Country } from "./ShopWalkIn";

type Rect = { x: number; y: number; w: number; h: number };
type Front = Rect & { wide: Rect; sign: { font: string; col: string; track?: number } };
let fronts: Promise<Record<Country, Front>> | undefined;

/** Picture of a shop with its real name on the sign. "wide" is 2:1 for a shop page, "tall" is 2:3 for a card. */
export function ShopFront({ country, name, shape = "wide", className }: {
  country: Country; name: string; shape?: "wide" | "tall"; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [W, H] = shape === "wide" ? [1280, 640] : [640, 960];

  useEffect(() => {
    let off = false;
    (async () => {
      fronts ??= fetch("/walkin/assets/fronts.json").then((r) => r.json());
      const f = (await fronts)[country];
      const img = new Image();
      img.src = `/walkin/assets/${country}/${shape === "wide" ? "wide" : "front"}.webp`;
      const font = f.sign.font.replace(/,(sans-serif|serif)$/, ',"Cairo",$1');
      await Promise.all([img.decode(), document.fonts.load(font.replace("#", "40"), name).catch(() => [])]);
      const x = ref.current?.getContext("2d");
      if (off || !x) return;
      const q = shape === "wide" ? f.wide : f;
      let size = q.h * H * 0.75;
      x.drawImage(img, 0, 0, W, H);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = f.sign.col;
      do x.font = font.replace("#", String(size)); while (x.measureText(name).width > q.w * W * 0.94 && (size -= 1) > 8);
      x.fillText(name, q.x * W, q.y * H);
    })().catch(() => { fronts = undefined; });
    return () => { off = true; };
  }, [country, name, shape, W, H]);

  return <canvas ref={ref} width={W} height={H} role="img" aria-label={name} className={className} style={{ width: "100%", display: "block" }} />;
}
