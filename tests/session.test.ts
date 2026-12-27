import { afterEach, expect, it, vi } from "vitest";
import { STARTER_DECK } from "../src/game/cards";

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock("../src/network/peer-client");
  vi.resetModules();
});

it("explains a friendly battle that cannot load and retries on the next attempt", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  let available = false;
  const offer = vi.fn();
  vi.doMock("../src/network/peer-client", () => {
    if (!available) throw new Error("Failed to fetch dynamically imported module");
    return { PeerRoomClient: class { offer = offer; setGameplayAvailable() {} } };
  });
  const { network } = await import("../src/network/session");
  const player = { name: "King", deck: [...STARTER_DECK] };
  await expect(network.offer(player, "classic")).rejects.toThrow("Couldn’t load friendly battles.");
  available = true;
  await network.offer(player, "classic");
  expect(offer).toHaveBeenCalledOnce();
});

it("does not start an abandoned invite or join after the network client loads", async () => {
  const offer = vi.fn();
  const answer = vi.fn();
  vi.doMock("../src/network/peer-client", () => ({
    PeerRoomClient: class {
      offer = offer;
      answer = answer;
      setGameplayAvailable() {}
    },
  }));
  const { network } = await import("../src/network/session");
  const player = { name: "King", deck: [...STARTER_DECK] };
  const pending = network.offer(player, "classic");
  network.leave();
  await pending;
  expect(offer).not.toHaveBeenCalled();

  const stale = network.answer("old invite", player);
  const current = network.offer(player, "double");
  await Promise.all([stale, current]);
  expect(answer).not.toHaveBeenCalled();
  expect(offer).toHaveBeenCalledExactlyOnceWith(player, "double");
});

it("ignores a delayed loading error after leaving a friendly setup", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.doMock("../src/network/peer-client", () => {
    throw new Error("Failed to load");
  });
  const { network } = await import("../src/network/session");
  const player = { name: "King", deck: [...STARTER_DECK] };
  const pending = network.answer("invite", player);
  network.leave();
  await expect(pending).resolves.toBeUndefined();
});
