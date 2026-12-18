/** Shared pieces of the interface. */
export const ui = {
  configMenu: {
    delete: "删除",
  },
  filterBar: {
    // The group of the options a listed game may have on
    options: "设置",
    // The one button outside the bar, with how many filters inside it are in force
    button: (on: number) => (on > 0 ? `筛选 · ${on}` : "筛选"),
    // Said to a reader as the filters change: how many games are left
    games: (count: number) => `${count} 局`,
    clear: "清除",
    clearFilters: "清除筛选",
    // At the foot of the panel, closing it as the button does
    collapse: "收起",
    // The last chip of a row that keeps to two lines, with how many options it folds
    more: (hidden: number) => `更多 ${hidden}`,
  },
  infoButton: {
    about: (a: string | number) => `${a}说明`,
    gotIt: "知道了",
  },
  optionRow: {
    // The chevron at the end of an option's row on the setup page
    showDetails: (option: string) => `展开${option}细节`,
    hideDetails: (option: string) => `收起${option}细节`,
  },
  roleSwitch: {
    host: "Host",
    player: "玩家",
    // What the switch is when it is on
    label: "玩家视角",
  },
  textMenu: {
    collapse: "收起",
  },
  toggle: {
    about: (a: string | number) => `${a}说明`,
    gotIt: "知道了",
  },
};
