import { CURRENT_RULES, DEPLOYMENT_FIX_RULES } from "../game/match-pacing";
import { averageCost, cardsForRules, type Card, type CardId } from "../game/cards";
import { GROUND_EMPRESS_COST } from "../game/deployment";

export const hasVariableCost = (id: CardId) => id === "mirror" || id === "spirit-empress";

export function cardCostLabel(card: Card): string {
  if (card.id === "mirror") return "Variable";
  if (card.id === "spirit-empress") return `${GROUND_EMPRESS_COST} or ${card.cost}`;
  return String(card.cost);
}

/** Price one play of each card at both ends of its possible range. */
export function deckAverageCostLabel(deck: readonly CardId[], version = CURRENT_RULES): string {
  if (!deck.some(hasVariableCost)) return averageCost(deck, version).toFixed(1);
  const cards = cardsForRules(version);
  const targets = deck.filter(id => id !== "mirror");
  if (!targets.length) return "Variable";
  const highCosts = targets.map(id => cards[id].cost);
  const lowCosts = targets.map(id => id === "spirit-empress" ? GROUND_EMPRESS_COST : cards[id].cost);
  const sum = (costs: number[]) => costs.reduce((total, cost) => total + cost, 0);
  let lowTotal = sum(lowCosts);
  let highTotal = sum(highCosts);
  if (deck.includes("mirror")) {
    // Older replays always copied the flying form, even after a ground play.
    const copyCosts = version >= DEPLOYMENT_FIX_RULES ? lowCosts : highCosts;
    lowTotal += Math.min(...copyCosts) + cards.mirror.cost;
    highTotal += Math.max(...highCosts) + cards.mirror.cost;
  }
  const low = (lowTotal / deck.length).toFixed(1);
  const high = (highTotal / deck.length).toFixed(1);
  return low === high ? low : `${low}–${high}`;
}
