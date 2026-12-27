function reveal(target: HTMLElement) {
  target.focus({ preventScroll: true });
  // Reveal the label and copy count along with the portrait.
  const row = target.matches("[data-collection]") ? target.parentElement! : target;
  row.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Search and filters should land on a card the player can actually use. */
export function focusFirstCollectionResult(grid: HTMLElement, clearFilters: HTMLElement) {
  const available = grid.dataset.collectionMode === "replace"
    ? grid.querySelector<HTMLElement>("[data-collection]:not(.in-deck)")
    : null;
  reveal(available ?? grid.querySelector<HTMLElement>("[data-collection]") ?? clearFilters);
}

/** Jump past the filters and move across the currently visible collection. */
export function bindCollectionNavigation(
  search: HTMLInputElement,
  grid: HTMLElement,
  clearFilters: HTMLElement,
) {
  const modified = (event: KeyboardEvent) =>
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    event.isComposing || event.keyCode === 229 || event.defaultPrevented;

  search.onkeydown = (event) => {
    if (modified(event) || (event.key !== "Enter" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    focusFirstCollectionResult(grid, clearFilters);
  };

  // A held Enter can move from search to Clear filters when there are no matches.
  clearFilters.onkeydown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault();
  };

  grid.onkeydown = (event) => {
    if (modified(event) || !(event.target instanceof HTMLButtonElement)) return;
    // Holding Enter in search should never replace a card.
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const cards = Array.from(grid.querySelectorAll<HTMLButtonElement>("[data-collection]"));
    const index = cards.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    // Re-read the rendered track count after rotation or a window resize.
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    switch (event.key) {
      case "Home": reveal(cards[0]); break;
      case "End": reveal(cards[cards.length - 1]); break;
      case "ArrowLeft": reveal(cards[index - 1] ?? cards[index]); break;
      case "ArrowRight": reveal(cards[index + 1] ?? cards[index]); break;
      case "ArrowUp": reveal(cards[index - columns] ?? search); break;
      case "ArrowDown": {
        const nextRow = index - (index % columns) + columns;
        if (nextRow < cards.length) reveal(cards[index + columns] ?? cards[cards.length - 1]);
        break;
      }
    }
  };
}
