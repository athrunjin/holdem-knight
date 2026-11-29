import type { Messages } from "../zh";

export const players: Messages["players"] = {
  title: "Players",
  ownName: "Me",
  playerList: {
    allPlayers: "All players",
    groups: "Groups",
    all: "All",
    filter: "Filter",
    sort: "Sort",
    inProgress: (a) => `${a} · in progress`,
  },
  playerPage: {
    thisPlayerCantBeFound: "This player can’t be found.",
    backToPlayers: "Back to players",
    editPlayer: "Edit player",
    name: "Name",
    back: "Back to players",
    edit: "Change the name",
    result: "By game",
    lastGames: (count) => `Last ${count} ${count === 1 ? "game" : "games"}`,
    barsShow: (count) => `Bars show the last ${count} games`,
    games: (count) => (count === 1 ? "1 game" : `${count} games`),
    headGames: (count) => (count === 1 ? "1 game" : `${count} games`),
    headWon: (count) => `won ${count}`,
    average: (amount) => `${amount} a game`,
    eachGame: "Each game's result",
    charges: "Paid",
    share: "Share of differences",
    shareNote: "not in the result",
    curve: "Running result",
    afterCharges: "After fees",
    showAfterCharges: "Show the line after fees",
    rangeStart: "From",
    rangeEnd: "To",
    to: "To",
    now: "Now",
    earliest: "First game",
    year: "Year",
    month: "Month",
    date: "Day",
    dayInvalid: "Not a day of the calendar.",
    dayBeforeStart: "The end cannot be before the start.",
    dayAfterEnd: "The start cannot be after the end.",
    payments: "Payments",
    late: (count) => `late ${count} ${count === 1 ? "time" : "times"}`,
    neverLate: "Never late",
    averageDays: (days) => `${days} ${days === 1 ? "day" : "days"} to pay on average`,
    nothingBetween: "No transfers are open.",
    gamesTitle: "Games",
    noGames: "No settled game in this period.",
    explain:
      "The net result is chips won or lost, without any share of a difference or insurance. Wages, table fees and shares of differences are listed apart. The running result adds the games up in order, from the first game to now unless other days are picked after its title; a tick at After fees draws a second line with wages and table fees taken off. It is narrowed by itself. Payments cover every period: the transfers still open and the bad debts, which can be ticked and confirmed here; late means paid more than 7 days after settlement, counted only where the time of the tick was kept.",
  },
  assign: {
    entry: "Assign to account",
    account: "Account",
    since: (day) => `Since ${day}`,
    waiting: "Waiting for confirmation",
    withdraw: "Withdraw",
    withdrawFailed: "Not withdrawn. Try again later",
    offline: "Needs a connection",
    title: (record) => `Assign “${record}” to an account`,
    // "Account ID", as the settings page calls it
    codeLabel: "Their account ID",
    codeNote: "They can copy their account ID in Me › Settings.",
    notACode: "An account ID is 8 characters, only 0–9 and A–F",
    noAccount: "No account has this ID",
    ownCode: "This is your own account ID",
    taken: (record, waiting) =>
      `This account already has “${record}”${waiting ? " · waiting" : ""}`,
    codeLine: (code) => `Account ID ${code}`,
    unavailable: "Can’t assign right now. Try again later",
    unsent: (count) =>
      count === 1
        ? "1 record isn’t sent yet. Send it first"
        : `${count} records aren’t sent yet. Send them first`,
    noRecord: "This player isn’t in the account yet. Try again later",
    explain: (games) =>
      games > 0
        ? `Once they confirm, they can see their own results in your ${games === 1 ? "1 game" : `${games} games`} and the game settings, but not others’ results, the rake or the books. Either of you can undo it at any time.`
        : "Once they confirm, they can see their own results in your games and the game settings, but not others’ results, the rake or the books. Either of you can undo it at any time.",
    send: "Send request",
    unassign: "Unassign",
    unassignNote:
      "Once unassigned, they no longer see your games. The records all stay with you, and you can assign it again later.",
    confirmUnassign: "Unassign",
    unassignFailed: "Not unassigned. Try again later",
  },
  library: {
    searchOrAddAPlayer: "Search or add a player",
    searchOrAddNameOrInitials: "Search or add: name or initials",
    create: (a) => `Create “${a}”`,
    noPlayersYetTypeAName:
      "No players yet. Type a name to add one, and pick them when you start a game.",
  },
};
