import type { Entity } from "./battle-core";
import { CURRENT_RULES, TARGET_AVAILABILITY_RULES } from "./match-pacing";

// These entities stay in the simulation for abilities and rendering. Unlike
// a buried Tesla, they cannot be hit even by a spell that bypasses burrow.
export function outsideCombat(e: Entity) {
  return !!e.banner || !!e.tunneling || e.rerollStart !== undefined;
}

export function hiddenTarget(e: Entity, version = CURRENT_RULES) {
  return (e.deploy <= 0 && e.burrow?.phase === "hidden") ||
    (version >= TARGET_AVAILABILITY_RULES && outsideCombat(e));
}
