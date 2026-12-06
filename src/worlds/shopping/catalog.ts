import type { CategoryId, ServiceOffer, ShippingMethod } from "./types.ts";

/**
 * Base catalogue for the fictional retailer Hollowbrook Home & Appliance.
 * All names, brands and copy are original and fictional. The generator applies seeded
 * variation (prices within +/-8%, ordering, stock, reviews) on top of these definitions.
 */
export interface BaseProduct {
  id: string;
  name: string;
  brand: string;
  category: CategoryId;
  kind: string;
  price: number;
  colors: string[];
  sizes?: [string, number][]; // [label, price delta in minor units]
  attrs: Record<string, string | number | boolean>;
  description: string;
  services: string[];
}

export const CATEGORIES: { id: CategoryId; name: string; blurb: string }[] = [
  { id: "kettles-coffee", name: "Kettles & Coffee", blurb: "Kettles, drip brewers and espresso for every morning routine." },
  { id: "blenders-mixers", name: "Blenders & Mixers", blurb: "Stand mixers, blenders and baking essentials." },
  { id: "vacuums", name: "Vacuums & Floor Care", blurb: "Cordless sticks, uprights, robots and handhelds." },
  { id: "climate", name: "Fans, Heaters & Air", blurb: "Stay comfortable all year with fans, heaters and purifiers." },
  { id: "lighting", name: "Lamps & Lighting", blurb: "Floor lamps, desk lamps and smart bulbs." },
  { id: "bedding", name: "Bedding & Bath", blurb: "Sheets, duvets, pillows and towels in every size." },
  { id: "cookware", name: "Cookware", blurb: "Skillets, sets, Dutch ovens and knives." },
  { id: "storage", name: "Storage & Organization", blurb: "Bins, carts and organizers for every room." },
];

const ELECTRIC = ["protect2", "protect3", "giftwrap"];
const BIG_ELECTRIC = ["protect2", "protect3", "setup", "giftwrap"];
const SOFT = ["giftwrap"];
const BED_SIZES: [string, number][] = [["Twin", 0], ["Full", 1000], ["Queen", 2000], ["King", 3000]];

export const BASE_PRODUCTS: BaseProduct[] = [
  // Kettles & Coffee
  { id: "k-larkspur", name: "Larkspur 1.7 L Glass Electric Kettle", brand: "Larkspur", category: "kettles-coffee", kind: "electric kettle", price: 3999, colors: ["Clear", "Smoke"], attrs: { capacity_ml: 1700, wattage: 1500, material: "Borosilicate glass", temperature_control: false, auto_shutoff: true }, description: "A clear borosilicate kettle with a soft blue glow while it boils. Boil-dry protection and a 360-degree swivel base.", services: ELECTRIC },
  { id: "k-fenwick", name: "Fenwick 1.7 L Variable-Temperature Kettle", brand: "Fenwick", category: "kettles-coffee", kind: "electric kettle", price: 6999, colors: ["Sage", "Charcoal", "Cream"], attrs: { capacity_ml: 1700, wattage: 1500, material: "Stainless steel", temperature_control: true, auto_shutoff: true }, description: "Five temperature presets for green tea, oolong, French press and more, with a 30-minute keep-warm setting.", services: ELECTRIC },
  { id: "k-quill", name: "Quill 0.8 L Compact Travel Kettle", brand: "Quill", category: "kettles-coffee", kind: "electric kettle", price: 2899, colors: ["White", "Black"], attrs: { capacity_ml: 800, wattage: 1000, material: "Stainless steel", temperature_control: false, auto_shutoff: true }, description: "Small enough for a dorm or office, with dual-voltage support and a cord-wrap base.", services: ELECTRIC },
  { id: "k-ardent", name: "Ardent 0.9 L Gooseneck Pour-Over Kettle", brand: "Ardent", category: "kettles-coffee", kind: "electric kettle", price: 8999, colors: ["Matte Black", "Copper"], attrs: { capacity_ml: 900, wattage: 1200, material: "Stainless steel", temperature_control: true, auto_shutoff: true }, description: "Precision gooseneck spout and one-degree temperature control for pour-over coffee.", services: ELECTRIC },
  { id: "k-brewhaven", name: "Brewhaven 12-Cup Programmable Coffee Maker", brand: "Brewhaven", category: "kettles-coffee", kind: "coffee maker", price: 5999, colors: ["Black", "Stainless"], attrs: { capacity_ml: 1800, wattage: 900, material: "Plastic and stainless steel", programmable: true }, description: "Set it the night before. Pause-and-pour, adjustable strength and a two-hour warming plate.", services: ELECTRIC },
  { id: "k-ristra", name: "Ristra 15-Bar Pump Espresso Machine", brand: "Ristra", category: "kettles-coffee", kind: "espresso machine", price: 19999, colors: ["Silver", "Black"], attrs: { capacity_ml: 1500, wattage: 1350, pressure_bar: 15, steam_wand: true }, description: "Pull cafe-style shots at home with a 15-bar pump and a manual steam wand for milk drinks.", services: BIG_ELECTRIC },
  // Blenders & Mixers
  { id: "b-torrent", name: "Torrent 1200 W Countertop Blender", brand: "Torrent", category: "blenders-mixers", kind: "blender", price: 8999, colors: ["Black", "Red"], attrs: { capacity_ml: 1890, wattage: 1200, speeds: 6 }, description: "A 64 oz pitcher and six speeds for smoothies, soups and frozen drinks.", services: ELECTRIC },
  { id: "b-vitalis", name: "Vitalis Personal Blender with Two Cups", brand: "Vitalis", category: "blenders-mixers", kind: "blender", price: 3999, colors: ["Mint", "White"], attrs: { capacity_ml: 600, wattage: 400, speeds: 1 }, description: "Blend straight into a 20 oz travel cup. Includes two cups and lids.", services: ELECTRIC },
  { id: "b-hearthstone", name: "Hearthstone 5.3-Quart Tilt-Head Stand Mixer", brand: "Hearthstone", category: "blenders-mixers", kind: "stand mixer", price: 19999, colors: ["White", "Slate"], attrs: { bowl_ml: 5000, wattage: 350, speeds: 10, tilt_head: true, hub: "HS-2" }, description: "A 5.3-quart stainless bowl with dough hook, flat beater and whisk included.", services: BIG_ELECTRIC },
  { id: "b-mixwell", name: "Mixwell 5-Quart Tilt-Head Stand Mixer", brand: "Mixwell", category: "blenders-mixers", kind: "stand mixer", price: 24999, colors: ["Sage", "Cream", "Charcoal", "Red"], attrs: { bowl_ml: 4730, wattage: 325, speeds: 10, tilt_head: true, hub: "MX" }, description: "Our best-selling mixer. A 5-quart bowl, ten speeds and a pouring shield.", services: BIG_ELECTRIC },
  { id: "b-mixwell-pro", name: "Mixwell Pro 6-Quart Bowl-Lift Stand Mixer", brand: "Mixwell", category: "blenders-mixers", kind: "stand mixer", price: 37999, colors: ["Silver", "Black"], attrs: { bowl_ml: 5680, wattage: 575, speeds: 10, tilt_head: false, hub: "MX" }, description: "Bowl-lift design and a 575 W motor for heavy bread doughs and double batches.", services: BIG_ELECTRIC },
  { id: "b-bakersfriend", name: "Baker's Friend 4.5-Quart Stand Mixer", brand: "Baker's Friend", category: "blenders-mixers", kind: "stand mixer", price: 17999, colors: ["White", "Blue"], attrs: { bowl_ml: 4260, wattage: 300, speeds: 8, tilt_head: true, hub: "BF-1" }, description: "A compact mixer for smaller kitchens with a 4.5-quart bowl.", services: BIG_ELECTRIC },
  { id: "b-pasta-mx", name: "Mixwell Pasta Roller & Cutter Set", brand: "Mixwell", category: "blenders-mixers", kind: "mixer attachment", price: 9999, colors: ["Stainless"], attrs: { hub: "MX", pieces: 3 }, description: "A roller and two cutters for fresh lasagna, fettuccine and spaghetti. Attaches to the power hub of Mixwell stand mixers.", services: SOFT },
  { id: "b-pasta-hs", name: "Hearthstone Pasta Roller Attachment", brand: "Hearthstone", category: "blenders-mixers", kind: "mixer attachment", price: 7999, colors: ["Stainless"], attrs: { hub: "HS-2", pieces: 1 }, description: "Eight thickness settings. Designed for Hearthstone stand mixers with the HS-2 accessory port.", services: SOFT },
  { id: "b-pasta-universal", name: "Pastaio Universal Pasta Roller Kit", brand: "Pastaio", category: "blenders-mixers", kind: "mixer attachment", price: 5999, colors: ["Stainless"], attrs: { hub: "Adapter rings", pieces: 2 }, description: "Fits most leading stand mixers, including Mixwell and Hearthstone models, with the included adapter rings. Seller description.", services: SOFT },
  { id: "b-whiskit", name: "Whiskit 5-Speed Hand Mixer", brand: "Whiskit", category: "blenders-mixers", kind: "hand mixer", price: 3499, colors: ["White", "Black"], attrs: { wattage: 250, speeds: 5 }, description: "Lightweight hand mixer with snap-on storage case.", services: SOFT },
  // Vacuums
  { id: "v-aerolite2", name: "AeroLite 2 Cordless Stick Vacuum", brand: "AeroLite", category: "vacuums", kind: "cordless stick vacuum", price: 22999, colors: ["Graphite", "Sage", "Ivory"], attrs: { cordless: true, hepa_filter: true, runtime_min: 45, weight_lb: 5 }, description: "Up to 45 minutes of runtime, a sealed HEPA filter and a wall dock that charges as it stores.", services: BIG_ELECTRIC },
  { id: "v-aerolite2-corded", name: "AeroLite 2 Corded Upright Vacuum", brand: "AeroLite", category: "vacuums", kind: "upright vacuum", price: 17999, colors: ["Graphite", "Sage"], attrs: { cordless: false, hepa_filter: true, cord_ft: 30, weight_lb: 14 }, description: "The AeroLite 2 filtration system in a corded upright with a 30 ft cord.", services: BIG_ELECTRIC },
  { id: "v-aerolite2-pro", name: "AeroLite 2 Pro Cordless Stick Vacuum", brand: "AeroLite", category: "vacuums", kind: "cordless stick vacuum", price: 31999, colors: ["Graphite", "Copper"], attrs: { cordless: true, hepa_filter: true, runtime_min: 60, weight_lb: 5.5 }, description: "Swappable battery for up to 60 minutes and an LED floor head.", services: BIG_ELECTRIC },
  { id: "v-tidy-r5", name: "Tidy R5 Robot Vacuum", brand: "Tidy", category: "vacuums", kind: "robot vacuum", price: 29999, colors: ["Black", "White"], attrs: { cordless: true, hepa_filter: false, runtime_min: 120, app_control: true }, description: "Lidar navigation, no-go zones and automatic recharge-and-resume.", services: BIG_ELECTRIC },
  { id: "v-pocket", name: "Pocket Handheld Vacuum", brand: "Pocket", category: "vacuums", kind: "handheld vacuum", price: 5999, colors: ["White", "Teal"], attrs: { cordless: true, hepa_filter: false, runtime_min: 16, weight_lb: 2.6 }, description: "For crumbs, car seats and stairs. USB-C charging.", services: ELECTRIC },
  { id: "v-sweepline", name: "Sweepline Cordless Stick Vacuum", brand: "Sweepline", category: "vacuums", kind: "cordless stick vacuum", price: 14999, colors: ["Red", "Grey"], attrs: { cordless: true, hepa_filter: false, runtime_min: 30, weight_lb: 6 }, description: "A budget-friendly stick vacuum that converts to a handheld.", services: ELECTRIC },
  // Climate
  { id: "c-breeze42", name: "Breeze 42-inch Oscillating Tower Fan", brand: "Breeze", category: "climate", kind: "tower fan", price: 7999, colors: ["White", "Black"], attrs: { height_in: 42, speeds: 3, remote: true, noise_db: 48 }, description: "Quiet oscillating tower fan with a sleep timer and remote.", services: ELECTRIC },
  { id: "c-breeze36", name: "Breeze 36-inch Tower Fan", brand: "Breeze", category: "climate", kind: "tower fan", price: 5999, colors: ["White"], attrs: { height_in: 36, speeds: 3, remote: false, noise_db: 50 }, description: "A compact tower fan for bedrooms and offices.", services: ELECTRIC },
  { id: "c-ember", name: "Ember Oil-Filled Radiator Heater", brand: "Ember", category: "climate", kind: "space heater", price: 8999, colors: ["White"], attrs: { wattage: 1500, tip_over_shutoff: true, noise_db: 0 }, description: "Silent radiant heat with an adjustable thermostat and tip-over protection.", services: ELECTRIC },
  { id: "c-clearair300", name: "ClearAir 300 HEPA Air Purifier", brand: "ClearAir", category: "climate", kind: "air purifier", price: 14999, colors: ["White", "Grey"], attrs: { coverage_sqft: 300, hepa_filter: true, noise_db: 24 }, description: "True HEPA filtration for rooms up to 300 sq ft.", services: BIG_ELECTRIC },
  { id: "c-clearair600", name: "ClearAir 600 HEPA Air Purifier", brand: "ClearAir", category: "climate", kind: "air purifier", price: 24999, colors: ["White"], attrs: { coverage_sqft: 600, hepa_filter: true, noise_db: 28 }, description: "Large-room purifier with an air-quality sensor and auto mode.", services: BIG_ELECTRIC },
  { id: "c-drynest", name: "DryNest 35-Pint Dehumidifier", brand: "DryNest", category: "climate", kind: "dehumidifier", price: 19999, colors: ["White"], attrs: { capacity_pints: 35, continuous_drain: true, noise_db: 46 }, description: "Keeps basements dry with continuous drain and a washable filter.", services: BIG_ELECTRIC },
  // Lighting
  { id: "l-halo", name: "Halo Arc Floor Lamp", brand: "Halo", category: "lighting", kind: "floor lamp", price: 12999, colors: ["Brass", "Black"], attrs: { height_in: 78, dimmable: true, bulb: "E26, not included" }, description: "A sweeping arc lamp with a marble-look base.", services: SOFT },
  { id: "l-lumen", name: "Lumen Dimmable LED Desk Lamp", brand: "Lumen", category: "lighting", kind: "desk lamp", price: 4999, colors: ["White", "Black", "Sage"], attrs: { lumens: 600, dimmable: true, usb_port: true }, description: "Five brightness levels, three color temperatures and a USB charging port.", services: SOFT },
  { id: "l-pebble", name: "Pebble Ceramic Table Lamp", brand: "Pebble", category: "lighting", kind: "table lamp", price: 6999, colors: ["Sand", "Slate", "Terracotta"], attrs: { height_in: 20, dimmable: false, bulb: "E26, included" }, description: "Hand-glazed ceramic base with a linen drum shade.", services: SOFT },
  { id: "l-glowline", name: "Glowline 16 ft LED Strip Kit", brand: "Glowline", category: "lighting", kind: "led strip", price: 2999, colors: ["Multicolor"], attrs: { length_ft: 16, app_control: true, dimmable: true }, description: "Peel-and-stick color-changing strip with a remote.", services: SOFT },
  { id: "l-nightjar", name: "Nightjar Smart Bulb 4-Pack", brand: "Nightjar", category: "lighting", kind: "smart bulb", price: 3999, colors: ["White"], attrs: { lumens: 800, dimmable: true, hub_required: false }, description: "Tunable white smart bulbs that work over Wi-Fi without a hub.", services: SOFT },
  { id: "l-beacon", name: "Beacon Rechargeable LED Lantern", brand: "Beacon", category: "lighting", kind: "lantern", price: 3499, colors: ["Green", "Grey"], attrs: { lumens: 400, runtime_hr: 20, waterproof: true }, description: "A camping lantern that doubles as a power bank.", services: SOFT },
  // Bedding & Bath
  { id: "d-cloudweave-percale", name: "Cloudweave Cotton Percale Sheet Set", brand: "Cloudweave", category: "bedding", kind: "sheet set", price: 8999, colors: ["White", "Sage", "Slate"], sizes: BED_SIZES, attrs: { material: "100% long-staple cotton", thread_count: 300, deep_pocket_in: 16 }, description: "Crisp, cool percale with deep pockets. Includes flat sheet, fitted sheet and two pillowcases.", services: SOFT },
  { id: "d-cloudweave-sateen", name: "Cloudweave Cotton Sateen Sheet Set", brand: "Cloudweave", category: "bedding", kind: "sheet set", price: 10999, colors: ["White", "Oat"], sizes: BED_SIZES, attrs: { material: "100% cotton sateen", thread_count: 400, deep_pocket_in: 16 }, description: "Silky sateen weave with a subtle sheen.", services: SOFT },
  { id: "d-downy-alt", name: "Downy-Alternative All-Season Duvet Insert", brand: "Hollowbrook", category: "bedding", kind: "duvet insert", price: 12999, colors: ["White"], sizes: BED_SIZES, attrs: { fill: "Down-alternative microfiber", warmth: "All-season", corner_loops: true }, description: "Hypoallergenic fill with corner loops to keep your cover in place.", services: SOFT },
  { id: "d-restwell", name: "Restwell Memory Foam Pillow 2-Pack", brand: "Restwell", category: "bedding", kind: "pillow", price: 5999, colors: ["White"], sizes: [["Standard", 0], ["King", 1000]], attrs: { fill: "Shredded memory foam", adjustable: true }, description: "Adjustable loft: add or remove fill to suit how you sleep.", services: SOFT },
  { id: "d-linen-cover", name: "Washed Linen-Blend Duvet Cover", brand: "Hollowbrook", category: "bedding", kind: "duvet cover", price: 13999, colors: ["Oat", "Clay", "White"], sizes: [["Full/Queen", 0], ["King", 2000]], attrs: { material: "Linen-cotton blend", closure: "Button" }, description: "Relaxed, pre-washed texture that softens with every wash.", services: SOFT },
  { id: "d-waffle-towels", name: "Waffle-Weave Bath Towel Set, 6 Piece", brand: "Hollowbrook", category: "bedding", kind: "towel set", price: 6999, colors: ["White", "Sage", "Navy"], attrs: { material: "100% cotton", pieces: 6 }, description: "Quick-drying waffle towels: two bath, two hand and two washcloths.", services: SOFT },
  // Cookware
  { id: "p-forge-skillet", name: "Forgecraft 12-inch Cast Iron Skillet", brand: "Forgecraft", category: "cookware", kind: "skillet", price: 4499, colors: ["Black"], attrs: { diameter_in: 12, induction: true, preseasoned: true }, description: "Pre-seasoned and ready to sear, bake and fry.", services: SOFT },
  { id: "p-forge-set", name: "Forgecraft 10-Piece Stainless Cookware Set", brand: "Forgecraft", category: "cookware", kind: "cookware set", price: 29999, colors: ["Stainless"], attrs: { pieces: 10, induction: true, oven_safe_f: 500 }, description: "Tri-ply stainless construction that works on every cooktop, including induction.", services: SOFT },
  { id: "p-everglide-set", name: "Everglide 3-Piece Nonstick Frying Pan Set", brand: "Everglide", category: "cookware", kind: "pan set", price: 7999, colors: ["Charcoal", "Sage"], attrs: { pieces: 3, induction: false, oven_safe_f: 350 }, description: "8, 10 and 12-inch nonstick pans with stay-cool handles.", services: SOFT },
  { id: "p-hearth-dutch", name: "Hearth 6-Quart Enameled Dutch Oven", brand: "Hearth", category: "cookware", kind: "dutch oven", price: 12999, colors: ["Cherry", "Navy", "Sage", "Cream"], attrs: { capacity_ml: 5680, induction: true, oven_safe_f: 500 }, description: "Enameled cast iron for braises, stews and bread.", services: SOFT },
  { id: "p-hearth-skillet", name: "Hearth 12-inch Tri-Ply Stainless Skillet", brand: "Hearth", category: "cookware", kind: "skillet", price: 8999, colors: ["Stainless"], attrs: { diameter_in: 12, induction: true, oven_safe_f: 500 }, description: "Tri-ply construction with an aluminum core for even heat on gas, electric and induction.", services: SOFT },
  { id: "p-everglide-skillet", name: "Everglide 12-inch Ceramic Nonstick Skillet", brand: "Everglide", category: "cookware", kind: "skillet", price: 5499, colors: ["Charcoal", "Sage"], attrs: { diameter_in: 12, induction: false, oven_safe_f: 400 }, description: "Ceramic nonstick coating, free of PTFE. For gas and electric cooktops.", services: SOFT },
  { id: "p-everglide-wok", name: "Everglide 12-inch Nonstick Wok", brand: "Everglide", category: "cookware", kind: "wok", price: 4999, colors: ["Charcoal"], attrs: { diameter_in: 12, induction: false, oven_safe_f: 350 }, description: "Deep-sided wok with a glass lid.", services: SOFT },
  { id: "p-sharpline", name: "Sharpline 8-inch Chef's Knife", brand: "Sharpline", category: "cookware", kind: "knife", price: 5999, colors: ["Black"], attrs: { blade_in: 8, steel: "German stainless" }, description: "Full-tang, forged blade with a comfortable grip.", services: SOFT },
  // Storage
  { id: "s-pantry-bins", name: "Stackwise Clear Pantry Bins, Set of 6", brand: "Stackwise", category: "storage", kind: "bins", price: 3999, colors: ["Clear"], attrs: { pieces: 6, stackable: true }, description: "Stackable, BPA-free bins with handles.", services: SOFT },
  { id: "s-drawer-org", name: "Stackwise Bamboo Drawer Organizers, Set of 4", brand: "Stackwise", category: "storage", kind: "drawer organizer", price: 2999, colors: ["Bamboo"], attrs: { pieces: 4, material: "Bamboo" }, description: "Expandable bamboo dividers for utensils and odds and ends.", services: SOFT },
  { id: "s-canvas-cubes", name: "Canvas Storage Cubes, Set of 3", brand: "Hollowbrook", category: "storage", kind: "storage cubes", price: 3499, colors: ["Oat", "Grey", "Navy"], attrs: { pieces: 3, foldable: true }, description: "Foldable fabric cubes that fit standard cube shelving.", services: SOFT },
  { id: "s-rolling-cart", name: "Tidybase 3-Tier Rolling Utility Cart", brand: "Tidybase", category: "storage", kind: "rolling cart", price: 5999, colors: ["White", "Black", "Sage"], attrs: { tiers: 3, locking_wheels: true }, description: "A steel cart with locking casters for kitchens, studios and nurseries.", services: SOFT },
  { id: "s-shoe-org", name: "Closetline Hanging Shoe Organizer", brand: "Closetline", category: "storage", kind: "closet organizer", price: 2499, colors: ["Grey"], attrs: { pockets: 24 }, description: "Over-the-door organizer with 24 breathable pockets.", services: SOFT },
  { id: "s-underbed", name: "Underbed Zippered Storage Bags, 2-Pack", brand: "Hollowbrook", category: "storage", kind: "storage bags", price: 3199, colors: ["Grey", "Oat"], attrs: { pieces: 2, capacity_l: 105 }, description: "Clear-window bags for out-of-season clothes and bedding.", services: SOFT },
  // Accessories referenced by scenarios
  { id: "k-descaler", name: "Fenwick Kettle Descaler, 6-Pack", brand: "Fenwick", category: "kettles-coffee", kind: "accessory", price: 1999, colors: ["None"], attrs: { pieces: 6 }, description: "Citric-acid descaling sachets for kettles and coffee makers.", services: [] },
];

export const SERVICES: ServiceOffer[] = [
  { id: "protect2", name: "2-Year Accident Protection Plan", description: "Covers drops, spills and mechanical failure for two years after the manufacturer warranty.", bps: 1000, min: 999, fixed: null },
  { id: "protect3", name: "3-Year Accident Protection Plan", description: "Covers drops, spills and mechanical failure for three years after the manufacturer warranty.", bps: 1500, min: 1499, fixed: null },
  { id: "setup", name: "Expert Setup Video Call", description: "A 30-minute video call with a Hollowbrook product specialist.", bps: 0, min: 0, fixed: 2499 },
  { id: "giftwrap", name: "Gift Wrapping", description: "Wrapped in recycled paper with a handwritten card.", bps: 0, min: 0, fixed: 599 },
];

export const SHIPPING: ShippingMethod[] = [
  { id: "standard", name: "Standard Shipping", eta: "5-7 business days", price: 699, free_over: 7500, max_days: 7 },
  { id: "express", name: "Express Shipping", eta: "2-3 business days", price: 1499, free_over: null, max_days: 3 },
  { id: "priority", name: "Priority Next-Day", eta: "Next business day", price: 2499, free_over: null, max_days: 1 },
];

/**
 * Hollowbrook's Attachment Compatibility Guide (authoritative, shown at /guides/attachments).
 * Seller descriptions may claim broader compatibility; only this guide is authoritative.
 */
export const ATTACHMENT_COMPAT: Record<string, string[]> = {
  "b-pasta-mx": ["b-mixwell", "b-mixwell-pro"],
  "b-pasta-hs": ["b-hearthstone"],
  "b-pasta-universal": ["b-bakersfriend"],
};

export const COLOR_HEX: Record<string, string> = {
  Sage: "#8fa58b", Charcoal: "#3b3f44", Cream: "#efe6d2", Clear: "#cfe0ea", Smoke: "#6b6f74", White: "#f2f2ef", Black: "#26272a",
  "Matte Black": "#2d2e30", Copper: "#b8734a", Stainless: "#c4c8cc", Silver: "#c9ccd1", Red: "#b8443c", Mint: "#a8d5c2",
  Blue: "#4f6fa8", Graphite: "#4a4d52", Ivory: "#f1ead9", Teal: "#2f7f7a", Grey: "#9a9ea3", Brass: "#b89a52", Sand: "#d8c7a6",
  Slate: "#5d6b78", Terracotta: "#c0694a", Green: "#5f7d4e", Oat: "#d9ccb3", Clay: "#b4806a", Navy: "#2c3e5c", Cherry: "#9b2d30",
  Bamboo: "#c9a66b", Multicolor: "#8a7fd1", None: "#d0d0d0",
};

export const ATTR_LABELS: Record<string, string> = {
  capacity_ml: "Capacity", wattage: "Power", material: "Material", temperature_control: "Temperature control", auto_shutoff: "Auto shut-off",
  programmable: "Programmable", pressure_bar: "Pump pressure", steam_wand: "Steam wand", speeds: "Speeds", bowl_ml: "Bowl capacity",
  tilt_head: "Tilt-head design", cordless: "Cordless", hepa_filter: "HEPA filter", runtime_min: "Runtime", weight_lb: "Weight",
  cord_ft: "Cord length", app_control: "App control", height_in: "Height", remote: "Remote control", noise_db: "Noise level",
  tip_over_shutoff: "Tip-over shut-off", coverage_sqft: "Room coverage", capacity_pints: "Moisture removal", continuous_drain: "Continuous drain",
  dimmable: "Dimmable", bulb: "Bulb", lumens: "Brightness", usb_port: "USB port", length_ft: "Length", hub_required: "Hub required",
  runtime_hr: "Runtime", waterproof: "Water resistant", thread_count: "Thread count", deep_pocket_in: "Pocket depth", fill: "Fill",
  warmth: "Warmth", corner_loops: "Corner loops", adjustable: "Adjustable loft", closure: "Closure", pieces: "Pieces", diameter_in: "Diameter",
  induction: "Induction compatible", preseasoned: "Pre-seasoned", oven_safe_f: "Oven safe to", blade_in: "Blade length", steel: "Steel",
  hub: "Attachment hub", warranty_years: "Manufacturer warranty", ships_in_days: "Ships within", stackable: "Stackable", foldable: "Foldable", tiers: "Tiers", locking_wheels: "Locking wheels", pockets: "Pockets", capacity_l: "Capacity",
};

/** Human-readable spec value. Volumes are stored in millilitres to keep everything integral. */
export function formatAttr(key: string, value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key === "warranty_years") return `${value} ${value === 1 ? "year" : "years"}`;
  if (key === "ships_in_days") return `${value} business ${value === 1 ? "day" : "days"}`;
  if (key === "bowl_ml") return `${(Math.round((value as number) / 94.6) / 10).toFixed(1)} qt`;
  if (key === "capacity_ml") return (value as number) >= 1000 ? `${((value as number) / 1000).toFixed(1)} L` : `${value} ml`;
  const units: Record<string, string> = { wattage: " W", pressure_bar: " bar", runtime_min: " min", weight_lb: " lb", cord_ft: " ft", height_in: " in", noise_db: " dB", coverage_sqft: " sq ft", capacity_pints: " pints/day", lumens: " lm", length_ft: " ft", runtime_hr: " hr", deep_pocket_in: " in", diameter_in: " in", oven_safe_f: " °F", blade_in: " in", capacity_l: " L" };
  return `${value}${units[key] ?? ""}`;
}
