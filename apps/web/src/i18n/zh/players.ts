/** The player library. */
export const players = {
  title: "玩家",
  // The name a guest's own record is made with, once, in the language of that moment
  ownName: "我",
  playerList: {
    allPlayers: "全部玩家",
    groups: "分组",
    all: "全部",
    filter: "筛选",
    sort: "排列方式",
    inProgress: (a: string | number) => `${a} · 开发中`,
  },
  playerPage: {
    thisPlayerCantBeFound: "找不到这位玩家。",
    backToPlayers: "回到玩家库",
    editPlayer: "修改玩家",
    name: "名字",
    back: "返回玩家库",
    result: "单局盈亏",
    lastGames: (count: number) => `近${count}场`,
    barsShow: (count: number) => `柱状图为最近 ${count} 场`,
    headGames: (count: number) => `${count}场`,
    headWon: (count: number) => `赢${count}场`,
    average: (amount: string) => `场均 ${amount}`,
    eachGame: "每局输赢",
    share: "分摊差额",
    shareNote: "不计入盈亏",
    curve: "盈亏曲线",
    afterCharges: "含费盈亏",
    showAfterCharges: "显示含费曲线",
    rangeStart: "开始日期",
    rangeEnd: "结束日期",
    to: "到",
    now: "现在",
    earliest: "最早一场",
    year: "年",
    month: "月",
    date: "日",
    dayInvalid: "日期无效，请检查年、月、日。",
    dayBeforeStart: "结束日期不能早于开始日期。",
    dayAfterEnd: "开始日期不能晚于结束日期。",
    payments: "付款",
    late: (count: number) => `逾期付清 ${count} 次`,
    neverLate: "没有逾期",
    averageDays: (days: number) => `平均 ${days} 天付清`,
    nothingBetween: "没有未完成的转账。",
    gamesTitle: "牌局",
    noGames: "这段时间没有参加过结算的牌局。",
    explain:
      "盈亏是筹码输赢，不含分摊的差额和保险。工资、台费和分摊的差额单独列出。盈亏曲线是按时间累计的盈亏，默认从第一场到现在，点标题后面的两个日期可以改变起止；勾选「含费盈亏」多画一条扣掉工资和台费之后的线。它有自己的积分、比例和盲注筛选。付款一栏不分时间段，列出现在还没完成的转账和坏账，可以直接勾选确认；逾期指结算 7 天后才付清，只统计记录了勾选时间的转账。",
  },
  /** Assigning a record to a person's account by its code (ADR 0056): the page, the dialog, the edit page */
  assign: {
    entry: "分配给账户",
    // Before the account's name and code, in the edit page's card of an assigned record
    account: "账户",
    // Under it: since when the account has held the record
    since: (day: string) => `${day} 起`,
    waiting: "等待对方确认",
    withdraw: "撤回",
    withdrawFailed: "没有撤回，请稍后再试",
    offline: "需要联网",
    title: (record: string) => `把「${record}」分配给账户`,
    codeLabel: "对方的账户编号",
    codeNote: "对方可以在「我的 › 设置」里复制账户编号。",
    notACode: "账户编号是 8 位，只有数字 0–9 和字母 A–F",
    noAccount: "没有这个账户编号",
    ownCode: "这是你自己的账户编号",
    // The account holds another record of this host's already, confirmed or still waiting
    taken: (record: string, waiting: boolean) =>
      `这个账户已有你的档案「${record}」${waiting ? " · 等待确认" : ""}`,
    codeLine: (code: string) => `账户编号 ${code}`,
    unavailable: "现在无法分配，请稍后再试",
    unsent: (count: number) => `还有 ${count} 条记录没有发送，发送后才能分配`,
    noRecord: "这位玩家还没有发送到账户，稍后再试",
    // What the account will read once it confirms, with the record's settled games where it has any
    explain: (games: number) =>
      games > 0
        ? `对方确认后，能看到自己在你这里 ${games} 局的结果和牌局设定；看不到别人的结果、抽水和账本。你和对方都可以随时取消。`
        : "对方确认后，能看到自己在你这里的牌局结果和牌局设定；看不到别人的结果、抽水和账本。你和对方都可以随时取消。",
    send: "发送给对方确认",
    unassign: "取消分配",
    unassignNote: "取消后，对方不再能看到在你这里的牌局，记录都留在你这里。之后可以重新分配。",
    confirmUnassign: "确认取消分配",
    unassignFailed: "没有取消分配，请稍后再试",
  },
  library: {
    searchOrAddAPlayer: "搜索或新建玩家",
    searchOrAddNameOrInitials: "搜索或新建：名字或拼音首字母",
    create: (a: string | number) => `新建「${a}」`,
    noPlayersYetTypeAName: "玩家库是空的。输入名字新建玩家，开局时就能直接选人。",
  },
};
