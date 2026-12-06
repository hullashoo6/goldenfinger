import { BASE_PRODUCTS, COLOR_HEX } from "./catalog.ts";

/**
 * Original, locally generated product illustrations (SVG). No external or third-party images.
 * One simple silhouette per product kind, tinted with the variant color.
 */
const SHAPES: Record<string, (c: string) => string> = {
  "electric kettle": (c) => `<path d="M70 70h80l10 90H60z" fill="${c}"/><path d="M150 85q35 5 25 45l-12 -3q8-28-15-30z" fill="${c}"/><path d="M70 75l-25-20 6-8 25 18z" fill="${c}"/><rect x="85" y="55" width="50" height="16" rx="6" fill="#333" opacity=".7"/><rect x="55" y="160" width="110" height="14" rx="5" fill="#2b2b2b"/>`,
  "coffee maker": (c) => `<rect x="60" y="40" width="100" height="135" rx="10" fill="${c}"/><rect x="75" y="95" width="70" height="55" rx="6" fill="#e9eef2" opacity=".85"/><rect x="85" y="110" width="50" height="40" fill="#3b2b22" opacity=".8"/><rect x="70" y="55" width="80" height="12" rx="4" fill="#222" opacity=".5"/>`,
  "espresso machine": (c) => `<rect x="45" y="50" width="130" height="110" rx="8" fill="${c}"/><rect x="85" y="95" width="50" height="10" fill="#222"/><rect x="95" y="125" width="30" height="25" rx="3" fill="#fff" opacity=".9"/><circle cx="150" cy="75" r="9" fill="#222" opacity=".6"/><rect x="40" y="160" width="140" height="12" rx="4" fill="#2b2b2b"/>`,
  blender: (c) => `<path d="M80 40h60l-8 90H88z" fill="#dfe9ef" opacity=".9"/><rect x="75" y="130" width="70" height="45" rx="8" fill="${c}"/><circle cx="110" cy="152" r="8" fill="#fff" opacity=".8"/><rect x="76" y="32" width="68" height="10" rx="4" fill="#333"/>`,
  "stand mixer": (c) => `<path d="M60 170h100v-15H60z" fill="${c}"/><path d="M135 155V70q0-25-30-25H70q-15 0-15 15v25h60v70z" fill="${c}"/><path d="M70 105h55l-6 45H76z" fill="#c9ced3"/><rect x="88" y="85" width="6" height="25" fill="#555"/>`,
  "hand mixer": (c) => `<path d="M50 70h110q10 0 10 12v18q0 12-10 12H50q-10 0-10-12V82q0-12 10-12z" fill="${c}"/><rect x="80" y="112" width="5" height="50" fill="#888"/><rect x="100" y="112" width="5" height="50" fill="#888"/><path d="M120 70q10-30 40-20" stroke="${c}" stroke-width="10" fill="none"/>`,
  "cordless stick vacuum": (c) => `<rect x="104" y="20" width="12" height="120" rx="5" fill="#555"/><rect x="92" y="60" width="36" height="55" rx="10" fill="${c}"/><path d="M75 150h70l8 22H67z" fill="${c}"/><rect x="98" y="20" width="24" height="18" rx="6" fill="${c}"/>`,
  "upright vacuum": (c) => `<rect x="85" y="40" width="50" height="110" rx="14" fill="${c}"/><rect x="105" y="15" width="10" height="30" fill="#555"/><path d="M65 150h90v22H65z" fill="#333"/><circle cx="110" cy="95" r="15" fill="#e8edf0" opacity=".8"/>`,
  "robot vacuum": (c) => `<circle cx="110" cy="110" r="65" fill="${c}"/><circle cx="110" cy="110" r="20" fill="#222" opacity=".35"/><rect x="85" y="55" width="50" height="10" rx="5" fill="#222" opacity=".4"/>`,
  "handheld vacuum": (c) => `<path d="M45 95h90l30-20v50l-30-15H45z" fill="${c}"/><path d="M110 95q20-40 45-10" stroke="${c}" stroke-width="12" fill="none"/>`,
  "tower fan": (c) => `<rect x="90" y="20" width="40" height="145" rx="18" fill="${c}"/><g stroke="#222" opacity=".35">${Array.from({ length: 9 }, (_, i) => `<line x1="98" x2="122" y1="${40 + i * 12}" y2="${40 + i * 12}"/>`).join("")}</g><ellipse cx="110" cy="172" rx="38" ry="8" fill="#333"/>`,
  "space heater": (c) => `<g fill="${c}">${Array.from({ length: 6 }, (_, i) => `<rect x="${55 + i * 19}" y="50" width="15" height="105" rx="7"/>`).join("")}</g><rect x="50" y="150" width="120" height="8" fill="#555"/>`,
  "air purifier": (c) => `<rect x="70" y="35" width="80" height="140" rx="16" fill="${c}"/><g fill="#222" opacity=".25">${Array.from({ length: 30 }, (_, i) => `<circle cx="${84 + (i % 6) * 10}" cy="${60 + Math.floor(i / 6) * 10}" r="2.5"/>`).join("")}</g><circle cx="110" cy="140" r="8" fill="#9bd3ae"/>`,
  dehumidifier: (c) => `<rect x="65" y="40" width="90" height="130" rx="10" fill="${c}"/><rect x="78" y="55" width="64" height="40" rx="4" fill="#222" opacity=".2"/><rect x="78" y="120" width="64" height="35" rx="4" fill="#9cc6e0" opacity=".6"/>`,
  "floor lamp": (c) => `<path d="M60 175h60v-8H60z" fill="#333"/><path d="M88 167V60q0-35 45-35" stroke="${c}" stroke-width="7" fill="none"/><path d="M118 25h50l-10 30h-30z" fill="${c}"/>`,
  "desk lamp": (c) => `<rect x="70" y="160" width="70" height="12" rx="4" fill="${c}"/><path d="M100 160l-15-60 45-35" stroke="${c}" stroke-width="7" fill="none"/><path d="M120 55l40 20-12 18-38-25z" fill="${c}"/>`,
  "table lamp": (c) => `<path d="M80 40h60l18 55H62z" fill="#efe7d8"/><path d="M85 95q-20 40 0 75h50q20-35 0-75z" fill="${c}"/>`,
  "led strip": () => `<path d="M30 140q40-80 80-40t80-40" stroke="url(#g)" stroke-width="12" fill="none"/><defs><linearGradient id="g"><stop offset="0" stop-color="#e05a6f"/><stop offset=".5" stop-color="#6b8cff"/><stop offset="1" stop-color="#5fd3a0"/></linearGradient></defs>`,
  "smart bulb": (c) => `<circle cx="110" cy="85" r="45" fill="${c}" stroke="#ddd"/><rect x="92" y="125" width="36" height="35" rx="5" fill="#bbb"/>`,
  lantern: (c) => `<rect x="80" y="55" width="60" height="100" rx="10" fill="${c}"/><rect x="90" y="70" width="40" height="65" rx="6" fill="#fff3c4"/><path d="M90 55q20-35 40 0" stroke="#333" stroke-width="5" fill="none"/>`,
  "sheet set": (c) => `<rect x="45" y="120" width="130" height="35" rx="6" fill="${c}"/><rect x="50" y="88" width="120" height="35" rx="6" fill="${c}" opacity=".85"/><rect x="55" y="56" width="110" height="35" rx="6" fill="${c}" opacity=".7"/>`,
  "duvet insert": (c) => `<rect x="40" y="70" width="140" height="90" rx="22" fill="${c}" stroke="#ddd"/><path d="M40 115h140M110 70v90" stroke="#ddd"/>`,
  "duvet cover": (c) => `<rect x="40" y="60" width="140" height="105" rx="8" fill="${c}"/><g fill="#fff" opacity=".7"><circle cx="70" cy="160" r="3"/><circle cx="110" cy="160" r="3"/><circle cx="150" cy="160" r="3"/></g>`,
  pillow: (c) => `<path d="M45 80q65-30 130 0v60q-65 30-130 0z" fill="${c}" stroke="#ddd"/>`,
  "towel set": (c) => `<rect x="55" y="60" width="110" height="40" rx="6" fill="${c}"/><rect x="60" y="100" width="100" height="35" rx="6" fill="${c}" opacity=".8"/><rect x="65" y="135" width="90" height="30" rx="6" fill="${c}" opacity=".6"/>`,
  skillet: (c) => `<circle cx="95" cy="110" r="55" fill="${c}"/><circle cx="95" cy="110" r="42" fill="#000" opacity=".2"/><rect x="145" y="102" width="55" height="16" rx="8" fill="${c}"/>`,
  "cookware set": (c) => `<rect x="40" y="95" width="70" height="60" rx="6" fill="${c}"/><rect x="115" y="110" width="65" height="45" rx="6" fill="${c}"/><rect x="35" y="88" width="80" height="8" rx="3" fill="#888"/>`,
  "pan set": (c) => `<ellipse cx="90" cy="120" rx="55" ry="22" fill="${c}"/><rect x="140" y="112" width="55" height="12" rx="6" fill="#333"/>`,
  "dutch oven": (c) => `<path d="M45 95h130v50q0 25-25 25H70q-25 0-25-25z" fill="${c}"/><ellipse cx="110" cy="92" rx="70" ry="14" fill="${c}"/><rect x="100" y="70" width="20" height="12" rx="5" fill="#333"/>`,
  wok: (c) => `<path d="M40 95q70 80 140 0z" fill="${c}"/><rect x="175" y="88" width="35" height="10" rx="5" fill="#333"/>`,
  knife: () => `<path d="M30 120l120-30 10 18-120 22z" fill="#cfd3d6"/><rect x="155" y="92" width="45" height="18" rx="6" fill="#222" transform="rotate(-12 175 100)"/>`,
  bins: (c) => `<rect x="45" y="80" width="60" height="80" rx="6" fill="${c}" stroke="#bbb"/><rect x="115" y="80" width="60" height="80" rx="6" fill="${c}" stroke="#bbb"/>`,
  "drawer organizer": (c) => `<rect x="40" y="80" width="140" height="70" rx="6" fill="${c}"/><path d="M85 80v70M130 80v70" stroke="#8a6a3c" stroke-width="4"/>`,
  "storage cubes": (c) => `<rect x="40" y="90" width="65" height="65" rx="6" fill="${c}"/><rect x="115" y="90" width="65" height="65" rx="6" fill="${c}"/><rect x="77" y="30" width="65" height="60" rx="6" fill="${c}" opacity=".85"/>`,
  "rolling cart": (c) => `<g fill="${c}"><rect x="60" y="50" width="100" height="10"/><rect x="60" y="95" width="100" height="10"/><rect x="60" y="140" width="100" height="10"/></g><path d="M62 50v105M158 50v105" stroke="${c}" stroke-width="5"/><circle cx="66" cy="165" r="7" fill="#333"/><circle cx="154" cy="165" r="7" fill="#333"/>`,
  "closet organizer": (c) => `<rect x="70" y="30" width="80" height="145" rx="4" fill="${c}"/><g fill="#fff" opacity=".35">${Array.from({ length: 8 }, (_, i) => `<rect x="${78 + (i % 2) * 36}" y="${40 + Math.floor(i / 2) * 33}" width="28" height="25" rx="3"/>`).join("")}</g>`,
  "storage bags": (c) => `<rect x="40" y="85" width="140" height="70" rx="10" fill="${c}"/><rect x="70" y="100" width="80" height="35" rx="4" fill="#fff" opacity=".5"/>`,
  accessory: () => `<rect x="70" y="50" width="80" height="110" rx="8" fill="#e8f0e3"/><rect x="80" y="70" width="60" height="20" rx="3" fill="#8fa58b"/>`,
};

export function productSvg(productId: string, color: string): string | null {
  const base = BASE_PRODUCTS.find((p) => p.id === productId);
  if (!base) return null;
  const hex = COLOR_HEX[color] ?? "#c8c8c8";
  const shape = (SHAPES[base.kind] ?? SHAPES.accessory) as (c: string) => string;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 200" role="img" aria-label="${base.name} in ${color}"><rect width="220" height="200" fill="#f6f4ef"/>${shape(hex)}</svg>`;
}
