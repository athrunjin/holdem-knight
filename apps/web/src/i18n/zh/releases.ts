/**
 * What each version changed, in a few plain sentences, keyed by version and newest first
 * (ADR 0059). The first is the running version: a pull request that changes what the app shows
 * adds a line here and bumps `appVersion` in `apps/web/package.json`. Nothing before
 * 2026.12.02.2 is written.
 */
export const releases = {
  "2026.12.16.2": [
    "修复：按输赢比例分摊差额时，玩家可能被扣过头，赢家变成要付钱。现在最多扣到 0，剩下的由保险或抽水承担。",
  ],
  "2026.12.16.1": ["修复：Host 标记几笔转账后，这一局会从玩家自己的战绩里消失。"],
  "2026.12.11.1": ["英文窄屏上，暂停计时按钮不再只显示图标；放不下时「结算并下桌」改用短词。"],
  "2026.12.02.6": ["修复：同一条记录被重复撤回时，筹码会算错。"],
  "2026.12.02.5": ["牌局进行中可以暂停一位玩家的计时。"],
  "2026.12.02.4": ["遇到新版本写下的记录时，会提示更新，其余记录照常可用。"],
  "2026.12.02.3": ["在「牌局」里左滑一局可以删除它。"],
  "2026.12.02.2": [
    "在「设置 › 版本更新」可以检查有没有新版本。",
    "更新后第一次打开会显示这次的更新内容，之后可以在「更新内容」里再看。",
    "回到应用时会自动检查新版本，有新版本时提示刷新，不会强制刷新。",
  ],
};
