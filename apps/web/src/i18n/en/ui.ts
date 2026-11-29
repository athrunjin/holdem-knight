import type { Messages } from "../zh";

export const ui: Messages["ui"] = {
  configMenu: {
    delete: "Delete",
  },
  filterBar: {
    options: "Options",
    button: (on) => (on > 0 ? `Filter · ${on}` : "Filter"),
    only: (label) => `${label} only`,
    games: (count) => (count === 1 ? "1 game" : `${count} games`),
    clear: "Clear",
    clearFilters: "Clear filters",
  },
  infoButton: {
    about: (a) => `About ${a}`,
    gotIt: "Got it",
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
