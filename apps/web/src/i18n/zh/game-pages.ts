/** The pages of a game: the list, the ledger, settings and settlement. */
export const gamePages = {
  ledger: {
    game: "牌局",
    thisGameCantBeFound: "找不到这局牌。",
    backToGames: "回到牌局列表",
    adjustBuyIns: "调整 Buy-in",
    removeFromThisGame: (a: string | number) => `把 ${a} 移出这局？`,
    settle: "结算",
    viewSettlement: "查看结算",
    anInsuranceHandIsUnfinished: "有一手保险没做完",
    finishOrDropItBeforeSettling: "这手的输赢和保险还没有记到牌局里。请先完成或放弃这手，再结算。",
    goToInsurance: "去保险页",
  },
  insurance: {
    thisChangeAppliesToThisGame: "这个修改会应用到本局，之后的保险都按新设置计算。继续？",
    undoThisBetItsWinOr: "撤销这笔保险？它的盈亏也会一起撤销。",
    undoThisHandsInsuranceItsWin: "撤销这手保险？这手的输赢和保险盈亏会一起撤销。",
    undoThisHandKeepingStacks: (names: string) =>
      `撤销这手保险？保险盈亏和为保费买入的手数会撤销。${names} 在这手之后改过筹码，筹码保持现在的数，不会还原。`,
    insuranceChipsPL: (a: string | number, b: string | number) => `保险筹码 ${a} · 盈亏 ${b}`,
    backToTheGame: "返回牌局",
    insuranceIsOffForThisGame: "这局没有开启保险，可以在设置里开启。",
  },
  settings: {
    editSettings: "修改设置",
    thisGamesInsuranceSettings: "本局保险设置",
    thisGamesTimeChargeSettings: "本局台费设置",
    thisGamesDealerWageSettings: "本局工资设置",
    thisGamesRakeSettings: "本局抽水设置",
    thisGamesBasics: "本局基础设置",
  },
  settlement: {
    thisGameHasNoInsuranceDealer: "这局没有开启保险、工资、台费或抽水。",
    charges: "计费规则",
    stillAtTheTableEveryoneHas: (a: string | number, b: string | number) =>
      `还有 ${a} 人在桌：${b}。全部离桌后才能结算。`,
    chooseAboveHowToHandleThe: "在上方选择差额的处理方案后显示结果。",
    backToTheLedger: "回到账本",
    lateLedger: {
      over: (a: string | number) => `结算后账本有变化，筹码多了 ${a}。先修改对局结果，再重新结算。`,
      short: (a: string | number) =>
        `结算后账本有变化，筹码少了 ${a}。先修改对局结果，再重新结算。`,
      seated: (a: string | number, b: string | number) =>
        `结算后账本有变化，还有 ${a} 人在桌：${b}。先修改对局结果，再重新结算。`,
    },
    collector: (a: string | number) => `代收人 ${a}`,
    fewestTransfers: "最优方案",
    share: "分摊",
    splitTheDifferenceInsurance: "差额分摊 - 保险",
    splitTheDifferenceRake: "差额分摊 - 抽水",
    splitTheDifference: "差额分摊",
    coverTheDifference: "补齐差额",
    keepTheDifference: "收取差额",
    difference: "差额",
    collector2: (a: string | number) => `代收人：${a}`,
    transfers: (a: string | number) => `转账方案 · ${a}`,
    settlementPng: (a: string | number) => `结算-${a}.png`,
    playerSettlementPng: (a: string | number, b: string | number) => `结算-${a}-${b}.png`,
    confirmSettlement: "确认结算",
    backToTheTable: "返回牌桌",
    makeImage: "生成图片",
    transfers2: "积分管理",
    couldntMakeTheImageTryAgain: "图片生成失败，请重试。",
    editResult: "修改对局结果",
    transfersHaveBeenMarkedDeleteThose: "已有积分转移被记录，是否删除并修改对局结果？",
  },
  newGame: {
    choosePlayers: "选择玩家",
    newGame: "开局设置",
    nextChoosePlayers: "下一步：选择玩家",
  },
  list: {
    all: "全部",
    unsettled: "未结清",
    // The filter panel's label for the row of unsettled games, which must fit its narrow label column
    unsettledRow: "未结清",
    // A row's part for what the chips came to: the Host's own play, or a player's with its insurance
    chips: "筹码",
    shared: "分摊",
    // A played game's corner marks: a transfer of the player's still to pay, or to receive
    toPay: "待交付",
    toReceive: "待收款",
    showParts: "展开明细",
    hideParts: "收起明细",
    showRevenue: "展开营收明细",
    hideRevenue: "收起营收明细",
    panda: "熊猫",
    kangaroo: "袋鼠",
    played: "对局时间",
    pastGames: "历史对局",
    sortedByTimeNewestFirst: "按时间排序：最新在前",
    sortedByTimeOldestFirst: "按时间排序：最早在前",
    collapsePastGames: "收起历史对局",
    noGamesMatch: "没有符合条件的牌局",
    noGamesYet: "暂无牌局",
    noGamesYet2: "还没有牌局",
    tapNewGameBelowToRecord:
      "点下方的「开局」，记录每位玩家的 Buy-in、补码和离桌，散局时自动算出谁该转给谁多少。",
    inProgress: "进行中",
    settling: "结算中",
    gamesYouPlayInAsA: "以玩家身份参加的牌局会显示在这里。",
    game: "牌局",
  },
  // Deleting a game: from its row on 牌局 by a swipe, or from the foot of its settings or settlement
  deleteGame: {
    deleteGame: "删除牌局",
    confirm: "删除",
    // What deleting means, for a game still under way and for a settled one
    liveNote: "这一局和它的记录将不再显示。",
    settledNote:
      "这一局将不再显示，收益、转账和玩家的战绩里不再计入；分配了档案的玩家也看不到这一局。",
    failed: "没能删除，请重试。",
    // Said to a reader once the game is deleted
    deleted: "已删除牌局",
  },
};
