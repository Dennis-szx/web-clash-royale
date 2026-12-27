import { expect, it } from "vitest";
import { Battle } from "../src/game/engine";
import { createMovingLightningPlan } from "../src/game/windup-health";
import { proposedTornado } from "../src/game/tornado-clock";
import { hiddenSpellTarget } from "../src/game/spell-targeting";
import { resumeAttackTarget } from "../src/game/attack-stun";
import { stageCard } from "./fixtures/hand";

function arena(archived = false) {
  const game = new Battle({ hero: "goblins", ai: false, seed: 123 });
  const b = archived ? new Battle({ replay: { ...game.exportReplay(), version: 139 } }) : game;
  b.players.blue.elixir = 10;
  b.players.red.elixir = 10;
  return b;
}

function dropFlag(b: Battle) {
  expect(b.play("blue", stageCard(b, "blue", "goblins"), 9, 21).ok).toBe(true);
  for (let i = 0; i < 30; i++) b.step();
  for (const unit of b.entities.filter(e => e.hero === "goblins")) b["hurt"](unit, 10000);
  const flag = b.abilityActor("blue", "goblins")!;
  expect(flag.banner).toBeDefined();
  return flag;
}

it.each([false, true])("keeps the Goblin flag out of placement and building targeting (archived=%s)", archived => {
  const b = arena(archived);
  const flag = dropFlag(b);
  const giant = b["spawn"]("giant", "red", flag.x, flag.y - 1, false, 0);
  expect(b.canPlace("blue", "knight", flag.x, flag.y).ok).toBe(!archived);
  b.step();
  expect(giant.target === flag.id).toBe(archived);
  if (!archived) expect(b.entities.find(e => e.id === giant.target)?.kind).toBe("tower");
});

it.each([false, true])("drops a retained target as soon as the Barbarian starts rolling (archived=%s)", archived => {
  const b = arena(archived);
  const rider = b["spawn"]("barbarians", "blue", 9, 20, false, 0);
  const enemy = b["spawn"]("knight", "red", 9, 19, false, 0);
  const ally = b["spawn"]("knight", "blue", 11, 19, false, 0);
  enemy.target = rider.id;
  b["resolveHero"](rider, "barbarian-barrel");
  b.step();
  expect(rider.rerollStart).toBeDefined();
  expect(enemy.target).toBe(archived ? rider.id : ally.id);
});

it.each([false, true])("ignores a tunneling Miner after stun and with a barrel Goblin in play (archived=%s)", archived => {
  const b = arena(archived);
  const miner = b["spawn"]("mighty-miner", "blue", 4, 20, false, 0);
  const enemy = b["spawn"]("knight", "red", 4, 19, false, 0);
  const ally = b["spawn"]("knight", "blue", 5.5, 19, false, 0);
  b["spawn"]("goblins", "blue", 14, 22, false, 0).targetScoreBias = 1;
  b["resolveAbility"](miner, "mighty-miner");
  const expected = archived ? miner.id : ally.id;
  expect(hiddenSpellTarget(miner, b.rulesVersion)).toBe(!archived);
  expect(resumeAttackTarget(enemy, [miner, ally], b.rulesVersion)?.id).toBe(expected);
  b.step();
  expect(miner.tunneling).toBe(true);
  expect(enemy.target).toBe(expected);
});

it.each([false, true])("reserves Lightning strikes for combatants (archived=%s)", archived => {
  const b = arena(archived);
  const flag = dropFlag(b);
  const target = b["spawn"]("skeletons", "blue", flag.x + 1, flag.y, false, 0);
  target.speed = 0;
  // The AI uses a different forecast when it must account for moving targets.
  for (const areas of [[], [proposedTornado("red", { x: 1, y: 1 })]]) {
    const plan = createMovingLightningPlan("red", b.entities, undefined, [], areas, b.rulesVersion);
    expect(plan(flag).map(s => s.entity.id)).toEqual(archived ? [flag.id, target.id] : [target.id]);
  }
  expect(b.play("red", stageCard(b, "red", "lightning"), flag.x, flag.y).ok).toBe(true);
  for (let i = 0; i < 15; i++) b.step();
  expect(b.areas[0].struck).toEqual([archived ? flag.id : target.id]);
  expect(target.hp > 0).toBe(archived);
});

it.each([false, true])("does not carry a new Freeze across the arena on an underground Miner (archived=%s)", archived => {
  const b = arena(archived);
  const miner = b["spawn"]("mighty-miner", "blue", 2, 20, false, 0);
  b["resolveAbility"](miner, "mighty-miner");
  expect(b.play("red", stageCard(b, "red", "freeze"), miner.x, miner.y).ok).toBe(true);
  for (let i = 0; i < 40; i++) b.step();
  expect(miner.tunneling).toBeUndefined();
  expect(miner.stun > 0).toBe(archived);
});
