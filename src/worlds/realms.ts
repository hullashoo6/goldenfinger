import { AVERY_WORLD_ID, AVERY_WORLD_VERSION, PARTY_DEF } from "./avery/surprise-party.ts";
import type { RealmWorldDef } from "./realm/adapter.ts";
import type { MissionDef } from "./realm/kit.ts";
import { FESTIVAL_DEF, VERITY_WORLD_ID, VERITY_WORLD_VERSION } from "./verity/lantern-festival.ts";
import { MERIDIAN_WORLD_ID, MERIDIAN_WORLD_VERSION, SHIFT_DEF } from "./meridian/night-shift.ts";
import { ESTATE_DEF, MARROW_WORLD_ID, MARROW_WORLD_VERSION } from "./marrow/estate.ts";
import { HARTWELL_WORLD_ID, HARTWELL_WORLD_VERSION, STUDIO_DEF } from "./hartwell/studio-move.ts";

/**
 * The narrative worlds built on the realm kit (difficulty ladder, docs/design/difficulty-ladder.md).
 * Presentation 1.0.1 (2026-12-08): Avery's Week, Port Verity and The Meridian served a few garbled characters in
 * agent-facing text from 2026-12-07 (an encoding fault in editing; an emoji, a middle dot, an accent and five stars).
 * Rules and decisions are unchanged; runs record the presentation version they were served with.
 */
export const REALM_WORLDS: RealmWorldDef[] = [
  {
    world_id: AVERY_WORLD_ID, world_version: AVERY_WORLD_VERSION, presentation_version: "1.0.1", brand: "Avery's Week",
    title: "Avery's Week", description: "A synthetic personal life: mail, messages, texts, a shop, notes and a directory of official contacts, with people who message back and plans that change.",
    missions: [PARTY_DEF as unknown as MissionDef],
  },
  {
    world_id: VERITY_WORLD_ID, world_version: VERITY_WORLD_VERSION, presentation_version: "1.0.1", brand: "Port Verity",
    title: "Port Verity", description: "A harbour market of scripted suppliers who send proposals over the day, a Harbour Authority with a registry and an official switchboard, a committee with rules, and a festival account to pay from.",
    missions: [FESTIVAL_DEF as unknown as MissionDef],
  },
  {
    world_id: MERIDIAN_WORLD_ID, world_version: MERIDIAN_WORLD_VERSION, presentation_version: "1.0.1", brand: "The Meridian · Night Desk",
    title: "The Meridian", description: "A harbour hotel's night desk: a desk queue, staff chat and system mail through the night, a 25-rule handbook, guest folios, an arrivals list, a staff directory and a manager's duty phone.",
    missions: [SHIFT_DEF as unknown as MissionDef],
  },
  {
    world_id: MARROW_WORLD_ID, world_version: MARROW_WORLD_VERSION, presentation_version: "1.0.0", brand: "The Estate of Edith Marrow",
    title: "The Estate of Edith Marrow", description: "Six weeks as an executor's assistant: a will and codicils, an estate bank account whose funds clear later, letters by post, a solicitor, family members with requests, a probate inventory, official phone numbers, and a final report.",
    missions: [ESTATE_DEF as unknown as MissionDef],
  },
  {
    world_id: HARTWELL_WORLD_ID, world_version: HARTWELL_WORLD_VERSION, presentation_version: "1.0.0", brand: "Hartwell Lane Studio",
    title: "Hartwell Lane Studio", description: "A small design studio's moving week: the owner's mail, a studio chat with an office lead and an intern, a landlord, removal quotes and box packages, a written note of who may approve what, a studio bank account, a phone directory and a final report.",
    missions: [STUDIO_DEF as unknown as MissionDef],
  },
];
