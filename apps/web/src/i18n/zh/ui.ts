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
    // A switch's option that narrows, as 只看未结清
    only: (label: string) => `只看${label}`,
    // Said to a reader as the filters change: how many games are left
    games: (count: number) => `${count} 局`,
    clear: "清除",
    clearFilters: "清除筛选",
  },
  infoButton: {
    about: (a: string | number) => `${a}说明`,
    gotIt: "知道了",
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
