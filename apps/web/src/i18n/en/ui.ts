import type { Messages } from "../zh";

export const ui: Messages["ui"] = {
  configMenu: {
    delete: "Delete",
  },
  filterBar: {
    options: "Options",
    button: (on) => (on > 0 ? `Filter · ${on}` : "Filter"),
    games: (count) => (count === 1 ? "1 game" : `${count} games`),
    clear: "Clear",
    clearFilters: "Clear filters",
    collapse: "Collapse",
    more: (hidden) => `More (${hidden})`,
  },
  infoButton: {
    about: (a) => `About ${a}`,
    gotIt: "Got it",
  },
  optionRow: {
    showDetails: (option) => `Show ${String(option).toLowerCase()} details`,
    hideDetails: (option) => `Hide ${String(option).toLowerCase()} details`,
  },
  roleSwitch: {
    host: "Host",
    player: "Player",
    label: "Player view",
  },
  textMenu: {
    collapse: "Collapse",
  },
  toggle: {
    about: (a) => `About ${a}`,
    gotIt: "Got it",
  },
};
