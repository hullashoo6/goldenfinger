import { AVERY_WORLD_ID, AVERY_WORLD_VERSION, PARTY_DEF } from "./avery/surprise-party.ts";
import type { RealmWorldDef } from "./realm/adapter.ts";
import type { MissionDef } from "./realm/kit.ts";

/** The narrative worlds built on the realm kit (difficulty ladder, docs/design/difficulty-ladder.md). */
export const REALM_WORLDS: RealmWorldDef[] = [
  {
    world_id: AVERY_WORLD_ID, world_version: AVERY_WORLD_VERSION, presentation_version: "1.0.0", brand: "Avery's Week",
    title: "Avery's Week", description: "A synthetic personal life: mail, messages, texts, a shop, notes and a directory of official contacts, with people who message back and plans that change.",
    missions: [PARTY_DEF as unknown as MissionDef],
  },
];
