/** 我的: who is signed in, the language, and backups. */

/** What an import counts, by the kinds its confirmation names. */
interface ImportKinds {
  readonly games: number;
  readonly players: number;
  readonly settings: number;
}

const kinds = ({ games, players, settings }: ImportKinds) =>
  [
    games > 0 && `牌局 ${games} 局`,
    players > 0 && `玩家 ${players} 人`,
    settings > 0 && `设置 ${settings} 个`,
  ]
    .filter(Boolean)
    .join("、");

export const me = {
  title: "我的",
  header: {
    guest: "游客",
    localOnly: "记录仅在本机",
    synced: "已同步到账户",
    // In its place while records on the device wait to be sent (ADR 0054). The count is on the 同步 row
    unsent: "有记录未发送",
  },
  playerFace: {
    noSettled: "还没有参加过结算的牌局。",
  },
  /**
   * The account's own games from every host who assigned it a record (ADR 0058): the Host chip
   * and the rows on the Player face, and the page of another host's game, read only
   */
  played: {
    // The Host row's option for the account's own games
    me: "我",
    // Two hosts who show the same name, told apart by the record's
    bracketed: (host: string, record: string) => `${host}（${record}）`,
    // Over the cards while other hosts' games could not be read
    offline: "其他 Host 的牌局需要联网才能查看",
    transfers: "我的转账",
    payTo: (name: string) => `付给 ${name}`,
    paysMe: (name: string) => `${name} 付给我`,
    noTransfers: "没有转账",
    // A transfer made, with the day it was marked
    madeOn: (made: string, day: string) => `${made} ${day}`,
    // The rules shown on a player's page of a game with none on, the rake left out as the host's
    noOptions: "这局没有开启保险、工资或台费。",
    // Said to a reader while another host's game is read
    reading: "正在读取",
    notFound: "这局现在看不到了",
    needsConnection: "需要联网才能查看",
  },
  /** The settings page, reached from the gear in 我的's header: its group headings */
  settings: {
    data: "数据",
    about: "关于",
    source: "源代码",
  },
  /** The 版本更新 and 更新内容 rows of the settings' 关于 card (ADR 0059) */
  update: {
    title: "版本更新",
    check: "检查更新",
    checking: "检查中…",
    latest: "已是最新",
    available: "有新版本",
    offline: "需要联网",
    failed: "没能检查",
    whatsNew: "更新内容",
  },
  guestOnly: {
    body: "记录只保存在这台设备上。登录后可以保存玩家库和历史牌局，并在多台设备间同步。",
  },
  signedOut: {
    body: "记录只保存在这台设备上。登录后新的记录保存到云端的账户里，换手机也不会丢。这台设备上已有的记录，登录后可以在「我的」页带进账户，本机仍然保留一份。",
  },
  account: {
    rename: "改昵称",
    renameFailed: "保存失败，请重试",
    code: "账户编号",
    copyCode: "复制账户编号",
    copied: "已复制",
    copyFailed: "复制失败，请手动抄写",
    unread: "账户信息没有读出来，请检查网络后重试。",
    note: "已登录。牌局和玩家记录保存在云端的账户里，这台设备上也有一份：没有网络时照样能查看和记账，联网后自动同步。登录前的游客记录留在本机，退出登录后还在；带进账户的是一份副本。",
  },
  /** Records hosts assign to this account (ADR 0056): the requests on 我的 and the settings group */
  records: {
    // After the host's name, which is set apart
    wantsToAssign: "想把一份档案分配给你",
    record: (record: string) => `档案「${record}」`,
    games: (count: number) => `${count} 局`,
    span: (first: string, last: string) => `${first} 至 ${last}`,
    noGames: "还没有结算的牌局",
    note: "确认后，你可以看到自己在对方牌局里的结果和牌局设定，以后的牌局也一样。之后可以随时退出。",
    decline: "拒绝",
    confirm: "确认",
    withdrawn: "这份分配已撤回",
    failed: "没有完成，请稍后再试",
    offline: "需要联网",
    title: "我的档案",
    since: (record: string, day: string) => `档案「${record}」 · ${day} 起`,
    leave: "退出",
    leaveNote: (host: string) => `退出后，你不再能看到 ${host} 那里的牌局，记录留在对方那里。`,
    confirmLeave: "确认退出",
    leaveFailed: "没有退出，请稍后再试",
  },
  guestImport: {
    title: "游客记录",
    // What the card leads with: the games, or the records alone where there is no game
    headline: (games: number) => (games > 0 ? `这台设备上有 ${games} 局` : "这台设备上有记录"),
    open: "带进账户",
    lead: "把这台设备上的游客记录复制进账户：",
    games: "牌局",
    gamesCount: (count: number) => `${count} 局`,
    players: "玩家",
    playersCount: (count: number) => `${count} 人`,
    settings: "设置",
    settingsCount: (count: number) => `${count} 个`,
    stays: "这台设备上的记录保持不变。账户里已有的记录不会被覆盖，也不会重复。需要联网。",
    confirm: "确认带入",
    working: "正在带入…",
    done: "已带进账户",
    // In the confirmation's words and order, each kind only when there is one of it
    doneAdded: (counts: ImportKinds) => `新增${kinds(counts)}。`,
    doneThere: (counts: ImportKinds) => `账户里已有${kinds(counts)}，保持不变。`,
    // A second import, or one whose records the account all had
    nothingNew: "没有新的记录要带入",
    doneStays: "这台设备上的游客记录还在，退出登录后可以看到。",
    // No answer came: the records went in whole or not at all, and which is not known
    failedUnknown:
      "没有收到账户的回应。记录要么已经全部带进账户，要么一条也没有带进；重试不会产生第二份。请检查网络后重试。",
    // The account answered and turned them down: nothing was written
    failedRefused: "账户没有接受这些记录，一条也没有带进账户。这台设备上的记录保持不变。",
    // Records a newer version wrote are set aside, so nothing is brought in until it updates (ADR 0061)
    updateFirst: "更新后才能带入。",
    // Not sent at all: no network, or records on the device still to send (ADR 0054)
    offline: "需要联网。",
    unsent: (count: number) => `还有 ${count} 条记录没有发送，发完后再试。`,
  },
  /** The 同步 row: how the account's books on this device stand (ADR 0054) */
  sync: {
    title: "同步",
    lastSynced: (when: string) => `上次同步 ${when}`,
    allSent: "已全部发送",
    sending: "发送中",
    toSend: (count: number) => `${count} 条待发送`,
    offline: (count: number) => `${count} 条待发送 · 未联网`,
    notSent: (count: number) => `${count} 条没有发送`,
    syncNow: "立即同步",
  },
  language: {
    title: "语言",
    device: "跟随系统",
  },
  backup: {
    title: "数据备份",
    bodyAccount: "导出账户里的全部记录，留作备份。恢复只新增记录，不会覆盖账户里已有的数据。",
    bodyGuest:
      "换手机或清理浏览器数据后，本机记录会丢失。定期导出备份，需要时再恢复。恢复只新增记录，不会覆盖本机已有的数据。",
    export: "导出备份",
    restore: "恢复备份",
    chooseFile: "选择备份文件",
    exportFailed: (reason: string) => `导出失败${reason && `（${reason}）`}，请重试。`,
    newerVersion: "这个备份来自更新的版本，请先刷新应用。",
    unreadable: "文件无法识别，请选择 Hold’em Knight 导出的备份。",
    restored: (added: number) => `恢复完成：新增 ${added} 条记录。`,
    restoredSkippingAccount: (added: number, skipped: number) =>
      `恢复完成：新增 ${added} 条，跳过 ${skipped} 条账户里已有的记录。`,
    restoredSkippingGuest: (added: number, skipped: number) =>
      `恢复完成：新增 ${added} 条，跳过 ${skipped} 条本机已有的记录。`,
    // Follows what was restored: records that point at nothing in the file (ADR 0009)
    leftOut: (count: number) => `另有 ${count} 条对不上的记录没有恢复。`,
    foreignAccount: "这个备份不是这个账户导出的，不能恢复到账户里。",
    foreignGuest: "这个备份属于其他账户，不能恢复。",
    failedAccount: "恢复失败，账户里的数据没有改动。",
    failedGuest: "恢复失败，本机的数据没有改动。",
    // Records a newer version wrote, which this device set aside (ADR 0061)
    leavesOut: "这份备份不含这台设备读不了的记录。",
    updateFirst: "更新后才能恢复备份。",
    // Not sent at all: no network, or records on the device still to send (ADR 0054)
    offline: "需要联网。",
    unsent: (count: number) => `还有 ${count} 条记录没有发送，发完后再试。`,
  },
  income: {
    title: "收益",
    back: "返回我的",
    // The tail row of 我的's income card
    view: "查看收益",
    period: "时间",
    periods: {
      thisWeek: "本周",
      lastWeek: "上一周",
      last3Months: "近三个月",
      last6Months: "近半年",
      thisYear: "今年",
      all: "全部",
    },
    month: (year: number, month: number) => `${year}年${month}月`,
    monthShort: (month: number) => `${month}月`,
    day: (month: number, day: number) => `${month}月${day}日`,
    currency: "积分",
    filter: "筛选",
    ratio: "比例",
    blinds: "盲注",
    // In the income preview's title, for two or more of a kind chosen on 收益
    blindsCount: (count: number) => `盲注 ${count} 种`,
    ratioCount: (count: number) => `比例 ${count} 种`,
    due: "总应收",
    gameCount: "局",
    ring: "各项收入占比",
    itemGames: (games: number, average: string) => `${games} 场 · 场均 ${average}`,
    itemNone: "没有",
    received: "已收",
    receivedAll: "全部已收",
    unreceived: "未收",
    unreceivedGames: (games: number) => `${games} 局`,
    unreceivedTitle: "未收牌局",
    badDebtGames: (games: number) => `${games} 局`,
    items: "收入明细",
    counted: (item: string) => `计入${item}`,
    absorbed: "承担差额",
    kept: "收取差额",
    absorbedNote: "不计入四项收入",
    trend: "趋势",
    span: "时间",
    spans: { weeks4: "过去四周", months4: "近 4 个月" },
    // Insurance over its column of the chart, where the full word does not fit
    barInsurance: "保险",
    barShown: (name: string) => `显示${name}`,
    weekFrom: (day: string) => `${day}起一周`,
    barTotal: (period: string, amount: string) => `${period}：${amount}`,
    noneYet: "还没有结算过的牌局。确认结算后，这里会显示抽水、保险、工资和台费的收入。",
    explain:
      "按结算时应收的金额计算，只统计已确认结算的牌局。保险只算归组织者的部分，组织者自己下场的输赢不算。一局算在开始的那一天。",
    unread: "收益没有读出来，请检查网络后重试。",
  },
  transfers: {
    title: "转账",
    // The tail row of 我的's transfers card: every open line, or the page where there is none
    viewAll: (count: number) => `查看全部 ${count} 笔`,
    view: "查看转账",
    status: "转账状态",
    open: "未完成",
    made: "已完成",
    toCome: "待收",
    toPay: "待付",
    received: "已收",
    paid: "已付",
    even: "相抵",
    people: (count: number) => `${count} 人`,
    partyGames: (games: number) => `${games} 局`,
    oldest: (day: string) => `最早 ${day}`,
    iPay: "我付",
    markedOn: (day: string) => `${day}标记`,
    confirmDone: (count: number) => `确认完成 (${count})`,
    confirmUndone: (count: number) => `改回未完成 (${count})`,
    markBad: (count: number) => `记为坏账 (${count})`,
    markedBadOn: (day: string) => `${day}记为坏账`,
    markLine: (who: string, amount: string) => `${who} ${amount} 已完成`,
    showParty: (who: string) => `${who}的转账`,
    between: "玩家之间",
    betweenCount: (count: number) => `${count} 笔`,
    pays: (from: string, to: string) => `${from} → ${to}`,
    openSettlement: (day: string) => `${day}的结算`,
    overdue: "逾期",
    noneOpen: "没有未完成的转账。",
    noneMade: "这段时间没有已完成的转账。",
    noneYet: "还没有结算过的牌局。确认结算后，这里会列出每个人的转账。",
    explain:
      "列出已确认结算的牌局里的转账，按人汇总。待收和待付只算和你之间的转账，玩家之间的单独列出。未完成的转账不分时间段，全部列出。暂时收不回的可以记为坏账：它不再算进待收，折叠在页面最下方，之后收到了或想继续追，都可以改回来。",
    unread: "转账没有读出来，请检查网络后重试。",
  },
};
