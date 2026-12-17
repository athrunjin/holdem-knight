import type { Messages } from "../zh";

export const gamePages: Messages["gamePages"] = {
  ledger: {
    game: "Games",
    thisGameCantBeFound: "This game can’t be found.",
    backToGames: "Back to games",
    adjustBuyIns: "Adjust buy-ins",
    removeFromThisGame: (a) => `Remove ${a} from this game?`,
    settle: "Settle",
    viewSettlement: "View settlement",
    anInsuranceHandIsUnfinished: "An insurance hand is unfinished",
    finishOrDropItBeforeSettling:
      "Its result and insurance are not in the game yet. Finish or drop the hand before settling.",
    goToInsurance: "Go to insurance",
  },
  insurance: {
    thisChangeAppliesToThisGame:
      "This change applies to this game: insurance from now on follows the new settings. Continue?",
    undoThisBetItsWinOr: "Undo this bet? Its win or loss is undone with it.",
    undoThisHandsInsuranceItsWin:
      "Undo this hand’s insurance? The hand’s result and its insurance are undone with it.",
    undoThisHandKeepingStacks: (names) =>
      `Undo this hand’s insurance? Its insurance and any hand bought for a premium are undone. ${names} changed chips after this hand, so their chips stay as they are now.`,
    insuranceChipsPL: (a, b) => `Insurance chips ${a} · P/L ${b}`,
    backToTheGame: "Back to the game",
    insuranceIsOffForThisGame: "Insurance is off for this game. It can be turned on in settings.",
  },
  settings: {
    editSettings: "Edit settings",
    thisGamesInsuranceSettings: "This game’s insurance settings",
    thisGamesTimeChargeSettings: "This game’s fee settings",
    thisGamesDealerWageSettings: "This game’s wage settings",
    thisGamesRakeSettings: "This game’s rake settings",
    thisGamesBasics: "This game’s basics",
  },
  settlement: {
    thisGameHasNoInsuranceDealer: "This game has no insurance, wage, fee or rake.",
    charges: "Charges",
    stillAtTheTableEveryoneHas: (a, b) =>
      `${a} still at the table: ${b}. Everyone has to leave before settling.`,
    chooseAboveHowToHandleThe: "Choose above how to handle the difference to see the result.",
    backToTheLedger: "Back to the ledger",
    lateLedger: {
      over: (a) =>
        `The ledger changed after settling: chips are ${a} over. Edit the result, then settle again.`,
      short: (a) =>
        `The ledger changed after settling: chips are ${a} short. Edit the result, then settle again.`,
      seated: (a, b) =>
        `The ledger changed after settling. Still at the table (${a}): ${b}. Edit the result, then settle again.`,
    },
    collector: (a) => `Collector ${a}`,
    fewestTransfers: "Direct transfers",
    share: "Share",
    splitTheDifferenceInsurance: "Split the difference - insurance",
    splitTheDifferenceRake: "Split the difference - rake",
    splitTheDifference: "Split the difference",
    coverTheDifference: "Cover the difference",
    keepTheDifference: "Keep the difference",
    difference: "Difference",
    collector2: (a) => `Collector: ${a}`,
    transfers: (a) => `Transfers · ${a}`,
    settlementPng: (a) => `settlement-${a}.png`,
    playerSettlementPng: (a, b) => `settlement-${a}-${b}.png`,
    confirmSettlement: "Confirm settlement",
    backToTheTable: "Back to the table",
    makeImage: "Make image",
    transfers2: "Transfers",
    couldntMakeTheImageTryAgain: "Couldn’t make the image. Try again.",
    editResult: "Edit result",
    transfersHaveBeenMarkedDeleteThose:
      "Transfers have been marked. Delete those marks and edit the result?",
  },
  newGame: {
    choosePlayers: "Choose players",
    newGame: "New game",
    nextChoosePlayers: "Next: choose players",
  },
  list: {
    all: "All",
    unsettled: "Unsettled",
    unsettledRow: "Owed",
    // A row's part for what the chips came to: the Host's own play, or a player's with its insurance
    chips: "Chips",
    shared: "Split",
    // A played game's corner marks: a transfer of the player's still to pay, or to receive
    toPay: "To pay",
    toReceive: "To receive",
    showParts: "Show the parts",
    hideParts: "Hide the parts",
    showRevenue: "Show the revenue",
    hideRevenue: "Hide the revenue",
    panda: "Panda",
    kangaroo: "Kangaroo",
    played: "Played",
    pastGames: "Past games",
    sortedByTimeNewestFirst: "Sorted by time: newest first",
    sortedByTimeOldestFirst: "Sorted by time: oldest first",
    collapsePastGames: "Collapse past games",
    noGamesMatch: "No games match",
    noGamesYet: "No games yet",
    noGamesYet2: "No games yet",
    tapNewGameBelowToRecord:
      "Tap “New game” below to record each player’s buy-ins, rebuys and cash-out. When the game breaks up, who pays whom is worked out for you.",
    inProgress: "In progress",
    settling: "Settling",
    gamesYouPlayInAsA: "Games you play in as a player will show here.",
    game: "Games",
  },
  deleteGame: {
    deleteGame: "Delete game",
    confirm: "Delete",
    liveNote: "This game and its record will no longer show.",
    settledNote:
      "This game will no longer show or count in income, transfers or players’ results. Players with an assigned record won’t see it either.",
    failed: "Couldn’t delete. Try again.",
    deleted: "Game deleted",
  },
};
