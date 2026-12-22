import type { Messages } from "../zh";

/** What each version changed, newest first: the same versions as the Chinese, in the same order. */
export const releases: Messages["releases"] = {
  "2026.12.23.1": [
    "The app’s code is now open source (AGPL-3.0): see Source code under About in the settings. The name and the logo are not included.",
    "Sections 7 and 8 of the terms of use changed with it: they no longer forbid copying or changing the code. The text of the privacy policy has not changed.",
  ],
  "2026.12.18.2": [
    "Improved: in a new game's setup, insurance, wage, fee and rake each take one row: the switch at the left, and at the right the settings in use and an arrow. Tap the name to switch saved settings, or the arrow to open the details in place. With all four on, the setup fits on one screen.",
  ],
  "2026.12.18.1": [
    "Improved: changing a player’s buy-ins takes one dialog and two taps. The change and the result show as you change the number, the button says what it confirms, such as Confirm +1, and a number that isn’t a whole buy-in says why.",
  ],
  "2026.12.17.15": [
    "Insurance: with rounding on, no cover pays a smallest chip or more over the share of the pot, or over what a tie costs. A premium rounded up could pay a dozen smallest chips over; it is now one smallest chip less. A very small pot may have no insurance because of this. Insurance already bought does not change.",
  ],
  "2026.12.17.14": [
    "Fixed: when setting up a game, the message about a wrong value goes away as soon as you correct it, without tapping Next again.",
  ],
  "2026.12.17.13": [
    "Corrected note: an account can be read and recorded in without a connection, and syncs once back online. It used to say it needed one.",
    "Corrected notes: where two stepped rates apply at once, the higher is charged, and so it is when a block is split evenly between two rates. How wages are worked out has not changed.",
    "The plan called “Fewest transfers” is now “Direct transfers”: players pay each other, though not always in the fewest transfers possible.",
  ],
  "2026.12.17.12": [
    "Improved: each game remembers whether Details was on, so you don’t have to turn it on again when you come back.",
    "Fixed: opening a game or its insurance page no longer shows an empty table or unknown players for a moment.",
    "Fixed: in the rake records, a line with no pot now shows “—” instead of N/A.",
    "Fixed: the two built-in odds tables had Chinese names in English. They are now 30 to 1 and 32 to 1.",
  ],
  "2026.12.17.11": [
    "Improved: screen readers now read the titles of dialogs, and the amounts on buttons in the game list, income, transfers and more.",
    "Improved: with a keyboard, the arrow keys move through drop-down lists, and closing a dialog or a list takes you back to where you were.",
  ],
  "2026.12.17.10": [
    "Improved: small icons, arrows, plus and minus buttons and number boxes are easier to tap. They look the same as before.",
  ],
  "2026.12.17.9": [
    "Fixed: on narrow phones the last column of the insurance table ran past the edge. It now fits on a 360px screen.",
    "Fixed: a seven-digit stack on the table page, such as 1,200,000, was cut short. It now takes two lines.",
  ],
  "2026.12.17.8": [
    "Fixed: with income filtered by ratio or blinds, the period menu could show the wrong number of games for the other periods. It now matches what you see after switching.",
    "Fixed: when players in a game share a name, the game and transfers a player sees for themselves left out the _1 and _2 after it. They now match the settlement page; games settled before change the next time they are updated.",
  ],
  "2026.12.17.7": [
    "Fixed: 25,50 pasted or typed into an amount at game setup or in the settings became 2550. It is now 25.50, and 1,200 is still 1200.",
    "Fixed: changing a game’s rake to a number written like 7.50 asked twice whether to apply it to the game. It now asks once.",
  ],
  "2026.12.17.6": [
    "Fixed: after leaving the insurance page, Edit on a cover already bought went back to Stake back. It now opens on the cover you bought, with a custom premium kept.",
  ],
  "2026.12.17.5": [
    "Fixed: with the settings page open, records written in another tab or just synced from another device were missing from an exported backup. It now has the latest records.",
  ],
  "2026.12.17.4": [
    "Fixed: a backup exported from a device holding records from a newer version could be refused whole when restored. It now restores, and so do such files exported before; records that don’t match the rest of the file are left out, and you are told how many.",
  ],
  "2026.12.17.3": [
    "Fixed: after giving up some tie cards, or selling them as two covers, the most a cover pays now goes by the cards it is on, not by the cards given up.",
    "A custom premium is now rounded to the smallest chip, as your insurance settings say. The number stays as you type it, and shows the premium sold once you leave the box.",
  ],
  "2026.12.17.2": [
    "Fixed: when a paused clock was resumed on a device whose time is behind, some minutes counted twice. The clock now goes on from the last pause.",
    "Fixed: undoing a cash-out on a device whose time is behind could leave the player's time stopped at the cash-out, so the table fee and wages came out low. Settled games are worked out again.",
  ],
  "2026.12.17.1": [
    "Fixed: at a few chip ratios and hourly rates, an exact half cent was dropped. Half a cent now always rounds up, and settled games are worked out again.",
    "Fixed: a rake cap or smallest chip set in blinds with decimals could come out slightly low. A cap of 1.15 BB at a big blind of 100, for example, is now 115 and not 114.",
  ],
  "2026.12.16.7": [
    "Fixed: when a settled game gained records later, from another backup or a second device, income, transfers and results kept the old figures. They now follow the ledger.",
    "New: if such a game no longer balances or has someone at the table again, its settlement page says so and lets you edit the result. Until you do, income, transfers and results keep the figures you last confirmed.",
  ],
  "2026.12.16.6": [
    "Fixed: a fee charged on sitting down was still charged at settlement in a game whose clock never started. It no longer is.",
  ],
  "2026.12.16.5": [
    "Fixed: in Quick outs, a river that ties can be recorded with no tie insurance sold, and the two split the pot.",
  ],
  "2026.12.16.4": [
    "Fixed: undoing an insurance hand after going to settlement and back could leave insurance with too many chips.",
  ],
  "2026.12.16.3": [
    "Fixed: confirming several transfers of one game in a row on Transfers could lose the earlier mark, and after confirming transfers of several games some lines went missing for a while.",
    "Fixed: cashing a player out twice in quick succession could count their chips twice.",
  ],
  "2026.12.16.2": [
    "Fixed: splitting a difference by win or loss could take too much and leave a winner paying. It now stops at 0, and insurance or rake takes the rest.",
  ],
  "2026.12.16.1": [
    "Fixed: a game went missing from its players’ own results once the host had marked a few transfers.",
  ],
  "2026.12.11.1": [
    "On narrow screens in English, the pause button shows a word again, not only its icon; where that is tight, Cash out & leave reads Cash out.",
  ],
  "2026.12.02.6": ["Fixed: chips were counted wrong when the same record was taken back twice."],
  "2026.12.02.5": ["Pause one player’s time during a game."],
  "2026.12.02.4": [
    "Records written by a newer version now ask for an update; everything else keeps working.",
  ],
  "2026.12.02.3": ["Swipe a game left on Games to delete it."],
  "2026.12.02.2": [
    "Settings › Updates checks for a new version.",
    "After an update, what changed shows once; What’s new shows it again.",
    "The app checks for a new version when you come back to it and offers a refresh; it never forces one.",
  ],
};
