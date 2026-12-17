# Test plan: table fee, wages and settlement UI

> Describes the app as of version **2026.12.17.13**. It was written for the first builds of table fees and wages, and the
> rules and cases have since been compared with the app and brought up to it. Case IDs have not moved: a case whose
> subject is gone says *Withdrawn*, and new cases come after the old ones of their group.

- Build: the current `main`, or the preview of the pull request being tested
- Test link: the pull request's preview, `https://<branch>.holdem-knight.pages.dev`, with its own data
- Live site, final check only: <https://holdem-knight.pages.dev>
- Pull requests that built these features: #68, #70, #71, #72, #80, #81
- Decisions: ADR [0022](../adr/0022-table-fee-and-wages.md), [0023](../adr/0023-seat-time-follows-game-clock.md),
  [0024](../adr/0024-itemized-charges-and-waivers.md), [0025](../adr/0025-wage-segments-and-billing-units.md),
  [0027](../adr/0027-wage-units-rounding-and-game-time-zone.md); improvement log #I-029 to #I-033 and #I-039 to #I-041

## 1. Release notes

What each pull request changed **at the time**. "Changed since" at the end lists what is different now; the rules and
the cases below always describe the app as it is.

### #68 Table fee and wages

- Game setup has 台费 and 工资 switches. Turning one on loads last time's values, with 默认配置 as another preset.
- Defaults: a table fee of 100 in the game's currency after 30 minutes at the table, and wages of 25 an hour at all hours.
- Wages have collapsed advanced settings: a different rate for some hours of the day, or after the game has run some
  hours. Only one can be on.
- At settlement both come off each player's cash result and go to the organizer. The game header and the games list
  show 台费 and 工资 labels.

### #70 Only time while the game clock runs counts

- A clock not started means the game has not started, and a paused clock means it is paused. Nobody's time counts then.
- "开局 N 小时后" means once the clock shows N hours, skipping pauses.
- The clock's color says whether time counts: green while it runs, gold while it is paused or not yet started. Nothing is charged while it is gold.

### #71 Detail mode and itemized settlement

- 桌上玩家 has a 含费 switch in games with fees, on to begin with: a folded card then shows the player's charges
  and their result after them. Beside it, the 详细模式 switch, always off to begin with, opens each player's card on their Buy-in
  record, counted time (live), wages and table fee so far, and cash result less those charges.
- Settlement shows one card per person. Wages are listed per rate, such as `¥25/时 × 1小时40分`, then the table fee.
  Each charge has a box; unticking it waives that charge for that player.
- Each rate counts whole minutes and rounds to the cent on its own. Backups move to version 8.

### #72 Settlement summary and folding cards

- A larger 结果 title with the blinds, date and host (a placeholder), and tiles for total buy-in, clock time and balance.
- The imbalance handling and the insurance owner each take one row that opens the choices.
- Players' cards start folded: one main row and one small right-aligned line (分摊, 保险, 工资, 台费, then their sum in
  gray). A 明细 switch opens or folds them all.
- The organizer's card lists 台费收入, 工资收入, 保险 and 补齐差额 apart, then the total.

### Changed since

- **Setup**: each option has its own list of settings, named after it (默认台费设置, 上次工资设置), and the whole setup has one
  at the top right (默认全局设置). The table fee's minimum is a switch, 5 minutes or none. Wages take rates by time of day and
  by game time together. 精确到 and 超出部分 set the unit and its rounding.
- **Table**: one player's time can be paused and carried on (暂停计时, 继续计时). 详细模式 is remembered for each game.
- **Settlement**: the handling of a difference is chosen over the balance tile. The insurance result goes to the
  organizer, with no choice of owner. A game with insurance, wages, a table fee or rake opens on its transfers with the
  organizer collecting. Each transfer, each player and the whole game can be shared as an image.
- **Games list**: a game can be deleted, history is narrowed by a period and a filter panel, and each row shows what the
  game brought the organizer.
- **Backups**: version 17.

## 2. Rules

Expected results follow these rules. Bug reports cite the rule number.

| Rule | Statement |
| --- | --- |
| R1 | Time at the table starts at buy-in, stops on leaving, and starts again on 回桌. Time away does not count, and neither does time while the player is paused (暂停计时). Changing the number of Buy-ins does not affect it. |
| R2 | Only time while the game clock runs counts. In a game whose clock was never started, everyone's time is 0 and no table fee or wages are charged. A game whose clock was started before #70 has no pause history, so it counts from buy-in to leaving. |
| R3 | Table fee: at most once per player per game, charged once their counted time reaches the minimum. Setup offers a minimum of 5 minutes (在桌满 5 分钟收, on by default) or none (上桌就收), which charges everyone once the clock has started. The amount must be above 0. An older game or saved setting with another minimum keeps it, and the switch then names that number. |
| R4 | Wages: a player's counted time is cut into billing units (精确到: 1, 15, 30 or 60 minutes) from when they sat down, with pauses and time away left out. A part unit at the end (超出部分) counts as a whole one when it is half or more (四舍五入, the default), never (向下取整) or always (向上取整), and one that counts runs on past the moment they left. Each unit is charged at the rate that covers more of it, or the higher rate on a tie. Each rate rounds half up to the cent. Example: ¥20 before midnight, ¥30 after, 30-minute units, 向上取整, 23:16 to 0:13 is 30 minutes at ¥20 and 30 at ¥30. Games from before PR #81 keep the charging they started with. |
| R5 | Rates by time of day (根据时间) and by game clock time (根据时长) can both be on, up to 3 of each and 4 in all; where both apply the higher rate wins. Time segments follow the game's time zone (R11). A game that starts inside the hours of a segment **with an end** is in it from the start. A last segment with **no end** (不截止) begins only when the local clock first reaches its hour after the game starts: with "from 0点", a game started at 1:00 stays at the base rate until the next midnight. Outside them all, the segments begin the next time the first one's hour comes round. On a daylight saving night they switch when the local clock shows their hours. Rates may be 0. |
| R6 | Table fees and wages change only cash results and go to the organizer. Chips and the table balance are unaffected. All cards' totals, the organizer's included, add up to 0, unless the difference is left unhandled (不做处理). |
| R7 | Waivers apply to one charge: a player's table fee, or a player's wages at one rate. They can be set on the game page and on the settlement page. They lock once the game is settled and can change again after 修改对局结果. |
| R8 | Fees are worked out for the whole game from the settings at settlement. Changing a rate during the game reprices all counted time, not only the time after the change. |
| R9 | A new game starts from the latest game's whole settings, its options on or off as they were there. Turning a switch on loads the latest game that had that option. With no earlier game, or after choosing 默认全局设置 in the list at the top right of game setup, the switches start off. Last time's settings are listed (上次台费设置, 上次全局设置) only when they equal neither the default nor a saved one. Values changed by hand read 自定义, or the saved name with 已修改 when they came from a saved one. |
| R10 | Backups are version 17. Backups from versions 1–16 still restore. A backup from a newer version is refused with 这个备份来自更新的版本，请先刷新应用。 |
| R11 | Each game keeps the time zone it was started in, and rates by time of day follow it on every device. A game from before PR #81 uses the viewing device's time zone. Dates on the page still show in the device's time. |
| R12 | Settlement tells players how they were charged. Each player's open card shows their Buy-in record, then 在桌 (time sat, to the second) and, with wages, 计费 (time charged). The settings icon at the end of the line under the blinds opens the game's rules in brief under the header, to read only, in the order 保险, 工资, 台费, 抽水: for insurance, whether tie cards count, whether a hit hands back the premium and the odds for 1, 3, 8 and 9 outs; the wage rates some player was charged at with the unit and rounding; the table fee with its minimum time; and the rake. An info icon beside the rules opens 计费规则 in words. The shared images show the figures, not these rules. |

## 3. Environment and data

### Environment

- Use the test link above, not the live site. A game can be deleted but a player cannot, so the players of a restored
  sample stay in the live site's player list.
- Cover at least iPhone Safari, including the app added to the home screen, and Android Chrome.
- The app is dark only, whatever the device is set to.
- The interface text quoted here is the Chinese one. On a device in another language, pick 中文 under 我的 → the gear icon
  → 语言 first.
- The preview link and the live site do not share local data, and clearing browser data removes test games.

### Suggested settings

- Wages of **¥60 an hour** (exactly ¥1 a minute), the table fee of ¥100 with its **5-minute** minimum, and a 1:1 chip
  ratio make the numbers easy to check by hand.
- To test two rates live, use the time-of-day rate from the current hour to the next, and let the game cross the hour.
- The after-hours rate needs at least an hour. Sample backup 06 covers it without waiting.

### Sample backup 06

The file is [`apps/web/sample-backups/06-table-fee-and-wages.json`](../../apps/web/sample-backups/06-table-fee-and-wages.json).
On the phone, open it on GitHub, tap **Download raw file**, then on the test link go to 我的 → the gear icon → 恢复备份.
The game is dated 2026-01-06 and is already settled. Times below are Beijing time, where it was played; the page shows
the device's. The clock ran 19:00–21:00, paused for 20 minutes, then ran from 21:20 to settlement. The table fee is ¥20
after 60 minutes, and wages are ¥30 an hour, then ¥50 an hour once the clock shows 3 hours.

| Player | Counted | Wages by rate | Table fee | Wages | Total |
| --- | --- | --- | --: | --: | --: |
| 张伟 | 4小时40分 | ¥30 × 3小时00分; ¥50 × 1小时40分 | ¥20 | ¥173.33 | +¥216.67 |
| 刘洋 | 1小时29分 | ¥30 × 1小时29分 (89 minutes 30 seconds, the part minute not charged) | ¥20 | ¥44.50 | -¥64.50 |
| 王芳 | 45分 | ¥30 × 45分 | 未满 | ¥22.50 | -¥72.50 |
| 李娜 | 2小时50分 | ¥30 × 1小时40分; ¥50 × 1小时10分 (left for 50 minutes, then 回桌) | ¥20 | ¥108.33 | -¥488.33 |
| 组织者 | — | 工资 +¥348.66, 台费 ¥20/人 × 3 +¥60.00 | — | — | +¥408.66 |

Transfers, 4 in all, as the game opens with the organizer collecting (代收人): 李娜 → 组织者 ¥488.33, 王芳 → 组织者 ¥72.50,
刘洋 → 组织者 ¥64.50, 组织者 → 张伟 ¥216.67. Under 最优方案: 李娜 → 组织者 ¥408.66, 李娜 → 张伟 ¥79.67, 王芳 → 张伟 ¥72.50,
刘洋 → 张伟 ¥64.50. The page names the organizer by their own name, or guest without an account.
The full expected results for every sample are in [`EXPECTED.md`](../../apps/web/sample-backups/EXPECTED.md).

## 4. Test cases

Priorities and severities are defined in the [testing README](README.md). "The organizer's name" is the name of the
account's own space, or guest without an account.

### A. Game setup

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| A-01 | P0 | Defaults | On a fresh test link with no earlier games, tap 开局 and turn on 工资 and 台费. | 工资: 基础薪资 ¥25.00/小时, 精确到每分钟, 超出部分 四舍五入, 分段薪资 folded. 台费: 基础台费 ¥100.00 / 人 / 台, 在桌满 5 分钟收 on. The sections come in the order 保险, 工资, 台费, 抽水, and their lists read 默认工资设置 and 默认台费设置. |
| A-02 | P0 | Last time's values | The previous game had custom wages and a custom table fee. Start a new game. | Both switches start on with the previous values. The lists read 上次工资设置 and 上次台费设置, the one at the top right 上次全局设置, and each also offers its default. |
| A-03 | P1 | Switching settings | With 台费 on: 1. pick 默认台费设置 2. change the amount. | 1. The defaults return. 2. The list reads 自定义, and 保存台费设置 appears under the section. |
| A-04 | P1 | Currency symbol | Tap 积分 and pick the kangaroo (袋鼠分). | The fee and wage inputs show $. |
| A-05 | P0 | Table fee checks | Enter the amounts 0, blank, 1.234 and -5. With an invalid one tap 下一步：选择玩家. Then turn 在桌满 5 分钟收 off and on. | 0 shows 必须大于 0, blank and 1.234 show 请输入有效的数字. The button stays on the page and says 有无效的数值，请检查标出的项后再试。 The minus of -5 is not taken, leaving 5. With the switch off it reads 上桌就收 (R3). |
| A-06 | P1 | Wage checks | Leave the hourly rate blank and tap 下一步：选择玩家, then enter 0 and tap it again. | Blank shows 请输入有效的数字 and blocks the step. 0 is allowed (R5). |
| A-07 | P0 | Both kinds of segment | Open 分段薪资, turn on 根据时间 and 根据时长, and add rows until no more can be added. | Both stay on. At most 3 rows of each kind and 4 in all. A note reads 两项同时生效时，按较高的时薪算。 |
| A-08 | P1 | Time segment checks | Under 根据时间, pick hours from the lists: leave the first row at 不截止 and look for the add button; then give it an end, add a row and make the two cover more than 24 hours. | Only the last row may have no end, and while it has none no row can be added. Each later row starts where the one before ends. The hour a row starts at is not offered as its end. More than 24 hours shows 时段不能重叠，合计不能超过 24 小时. |
| A-09 | P1 | After-hours checks | Under 根据时长 enter 0, 49, 1 and 48 hours. Then give a second row fewer hours than the first. | 0 and 49 show 小时数请填 1–48 的整数. 1 and 48 are fine. The second row shows 后一段的小时数要比前一段大. |
| A-10 | P1 | Saved settings | 1. Tap 保存全局设置 and name it. 2. On a new game, pick it in the list at the top right. 3. Pick 默认全局设置 there. | 2. Every section matches what was saved. 3. The four switches turn off (R9). |
| A-11 | P1 | Changing settings mid-game | In an open game with records, tap the settings icon in the header, turn off 台费, change 工资 and save. | The page is titled 修改设置 and says 已有账本记录，积分、比例、盲注和 Buy-in 不能再修改。 In the header 台费 turns gray and struck through. Settlement prices the whole game with the new settings (R8). |

### B. Timing

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| B-01 | P0 | Clock not started | A game with fees and players, insurance and rake off, 开局后直接开始计时 left unticked, Start not tapped. 1. Look at the game page in 详细模式. 2. Wait 6 minutes and settle. | 1. The clock reads Start in gold, and each card shows 在桌 0:00:00 · 计费 0分 and 台费 ¥100/人 · 未满 差 5 分. 2. Nobody is charged: no wage line, and the table fee reads 未满 5 分钟 with a dash, or 未开始计时 where it has no minimum. The organizer has no card (R2). |
| B-02 | P0 | Starting the clock | As above, tap Start. Then start another game with 开局后直接开始计时 ticked. | The clock turns green and each player's time ticks every second. The second game's clock is running as it opens. |
| B-03 | P0 | Pause and resume | With the clock running, pause for 2 minutes, then resume. | While paused the clock is gold and times stop. On resuming it turns green, times carry on, and the 2 minutes do not count. |
| B-04 | P0 | Leaving and 回桌 | With the clock running, one player leaves. Open 已结算 (1) and tap 回桌 3 minutes later. | Their time stops while away and carries on after 回桌. Settlement counts both stretches (R1). With several away, 全部回桌 brings them all back. |
| B-05 | P1 | Joining late | After 10 minutes on the clock, add a player. | Their time starts from 0. |
| B-06 | P1 | Removing a mistake | A player with only 1 Buy-in and nothing else. Tap their Buy-in number, then 移出这局, and confirm. | A dialog asks 把 (name) 移出这局？ Once confirmed they are not in the settlement and are not charged. |
| B-07 | P1 | Changing Buy-ins | With the clock running, tap a player's Buy-in number and add 2, then take 1 off. | A second step shows the change before it is made. Their time is unaffected. |
| B-08 | P2 | Older games | A game whose clock was started before PR #70, if any. Turn on wages and settle. | Time counts from buy-in to leaving, regardless of pauses (R2). |
| B-09 | P0 | Pausing one player | With the clock running, open a player's card and tap 暂停计时. Wait 2 minutes, look at the others, then tap 继续计时. | A gold 暂停 follows the player's name and their 在桌 line stands still with 暂停中 in it, while the others tick on. After 继续计时 it carries on from where it stopped, and the 2 minutes are not charged (R1). |

### C. Detail mode during the game

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| C-01 | P0 | Default | Open a game with fees and one without. | With fees, 含费 and 详细模式 sit at the right of 桌上玩家 (n): 含费 starts on and 详细模式 off, and each folded card has a line with 工资 and 台费, then 合计. Without fees there is no 含费 switch, and 详细模式 starts off. |
| C-02 | P0 | What it shows | A game with fees, clock running, 详细模式 on. | Each player's first row is unchanged. Below it, as on their settlement card: the Buy-in record (带入, then 带出 with the current time and chips), 在桌 H:MM:SS · 计费, a line such as 工资 ¥60/时 × 6分 for each rate and 台费 ¥100/人 (or 未满 差 N 分 with a dash), each charge with a box, then 合计 with 暂停计时 and 结算并下桌 (green for a win, red for a loss). |
| C-03 | P0 | Checking the numbers | Wages ¥60 an hour, table fee ¥100 after 5 minutes, 1:1. After 6 minutes on the clock, set a player's chips 100 above their buy-in. | 台费 -¥100.00, 工资 -¥6.00, 合计 -¥6.00 (100 − 100 − 6). |
| C-04 | P1 | The switches | Turn 详细模式 on and 含费 off, leave the game and open it again. Open another game. | The details hide and show without changing data. Turning 含费 off takes the line of charges off the folded cards and leaves 详细模式 as it was. On return 详细模式 is still on and 含费 is on again. The other game keeps its own 详细模式. |
| C-05 | P1 | Games without fees | Turn detail mode on in a game without fees. | The Buy-in record, 带出 and 合计 show, with no time or charges. |
| C-06 | P1 | The insurance seat | A game with insurance, 详细模式 on. | The insurance seat is a row on the organizer's card, with a calculator icon and 保险. It has no details, and a tap opens 算保险. |
| C-07 | P1 | Waivers carry over | Waive a player's table fee at settlement, then tap 返回牌桌. | Detail mode shows the table fee struck through with its box unticked, and 合计 no longer subtracts it (R7). |
| C-08 | P0 | Settling one player | Open a player's card and tap 结算并下桌 once. Tap again while it is lit. | First tap: the button lifts, reads 确认结算 and its green fill runs out from the right over 5 seconds, and the player's Buy-in and chips blink and stay gold. Second tap: the player moves to 已结算 (n) with the chips on the page, and no dialog opens. |
| C-09 | P0 | The light goes out | Tap 结算并下桌 once and wait 5 seconds, then tap once more. | After 5 seconds the button reads 结算并下桌 again and nobody has left. The next tap only lights it again. |
| C-10 | P1 | A double tap | Tap 结算并下桌 twice as fast as you can. | The button is lit and the player is still at the table. |
| C-11 | P1 | Waiving from the game page | Untick a player's table fee on their open card, then settle the game. | 合计 on the card drops the fee at once, and the settlement page shows the same box unticked. |

### D. Settlement amounts

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| D-01 | P0 | Sample 06 in full | Restore sample backup 06, open the 2026-01-06 game from 历史对局 and turn on 明细. | Each player's wage lines, table fee and total, the organizer's +¥408.66 and the 4 transfers match section 3. |
| D-02 | P0 | Table fee threshold | The 5-minute minimum. One player leaves after 5:05 counted, another after 4:50. Settle. | The first pays the fee. The second shows 台费 ¥100/人 · 未满 5 分钟 with a dash for the amount (R3). |
| D-03 | P0 | Wage rounding | ¥25 an hour, 精确到每分钟, 四舍五入. Leave between 61:30 and 62:29 counted and settle. Set 超出部分 to 向下取整 on a game left at 61:30 to 61:59. | The line reads 工资 ¥25/时 × 1小时02分 with -¥25.83. With 向下取整 it reads 1小时01分 with -¥25.42 (R4). |
| D-04 | P0 | Two rates by time of day | ¥120 an hour for the current hour, ¥60 otherwise. Start the clock 5 minutes before the hour and settle 5 minutes after. | Two wage lines, one per rate, each with the right time and amount, adding up to the wages in total. |
| D-05 | P1 | Two rates after some hours | Sample 06, 张伟's details. | 工资 ¥30/时 × 3小时00分 -¥90.00 and 工资 ¥50/时 × 1小时40分 -¥83.33. |
| D-06 | P0 | Going to the organizer | Any game with fees, the organizer's card opened. | 工资 is the sum of wages and 台费 ¥100/人 × n the sum of the n table fees charged. 合计 is the sum of the card's lines and seats, and all cards' totals add up to 0 (R6). |
| D-07 | P0 | Waiving a table fee | Before settling, untick a player's table fee, then reload the page. | The line turns gray and struck through, and the folded card says 台费 已免. The player's 合计 rises by the fee, the organizer's 台费 line counts one fewer, and the transfers update. The waiver survives the reload (R7). |
| D-08 | P1 | Waiving one wage rate | A player with two wage lines. Untick one. | The other is still charged, and the folded line counts only what is still charged. |
| D-09 | P0 | Locked once settled | Tap 确认结算 and try a box, then tap 修改对局结果 and try again. | After settling the boxes are dimmed and do not change: the page scrolls until 积分管理 is at the bottom and 修改对局结果 is ringed in gold. After 修改对局结果 the boxes change again. |
| D-10 | P1 | Fees and a difference | Unbalanced books, for example by typing in extra chips. Tap 结算 and look at the dialog, then 一键离桌并结算. On the settlement page tap the gold text over the balance tile and try each handling, once with too many chips and once with too few. | The dialog asks for 差额处理方式, with the organizer chosen to begin with. With too many the list on the page reads 水上比例分摊, (organizer's name) 承担 and 不做处理, with too few 水下比例分摊 and 收取. A split adds 差额分摊 as the last line on the winners' cards, or the losers'. The organizer taking it adds 补齐差额, or 收取差额, to their card. 不做处理 adds neither, and the totals then do not add up to 0. |
| D-11 | P1 | Fees and insurance | Insurance with a result, then settle. Restore sample 05, an older game. | The result is in the 保险 row on the organizer's card and in their 合计, with no choice of owner. In sample 05 it still goes to 刘洋, whose card has a 保险 line of -¥20.00, as it was settled. All totals are right. |
| D-12 | P2 | Australian dollars | A game in AUD. Settle. | Every amount shows $ and is formatted correctly. |

### E. Settlement page

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| E-01 | P0 | Summary | Open any settlement. | The header is the game page's: the blinds, the currency's mark and their cash value, and under it the Buy-in in big blinds, the four option labels in the order 保险, 工资, 台费, 抽水 and the settings icon. Below, a line with the organizer's name and the start date, weekday and time. Three centered tiles: 总 Buy-in · the number of Buy-ins over their cash value; 时长 (clock time, or — without a clock); and 筹码配平 with a green tick, or 未配平 in red over 多 or 少 and the difference in cash. A tap on the first or the last switches its figure to chips and back. The cards sit under 对局总览. |
| E-02 | P0 | Handling a difference | Settle unbalanced books. 1. Look at the page. 2. Tap the gold text over the balance tile and pick another handling. 3. Tap it again, then tap outside the list. | 1. The handling chosen in the 结算 dialog stands in gold at the right, over the balance tile. 2. Three choices open under it, and picking one closes them, changes the text and the results at once. 3. Nothing changes. With balanced books there is no such text. A game that became unbalanced after that, by records from another device, reads 选择处理方案, and the results area says 在上方选择差额的处理方案后显示结果。 until one is picked. |
| E-03 | — | *Withdrawn*: insurance owner row | The owner of the insurance result can no longer be chosen; it goes to the organizer. See D-11. | — |
| E-04 | P0 | Folded cards | A game with fees, opened with 明细 off. | Every card is folded. The first row's 金额 is the result from the chips alone (green, red, or gray for 0). The line below lists 差额 or 分摊, 保险, 工资 and 台费 in that order, where present, then 合计 at the right with the final result. A group waived in full shows 已免. |
| E-05 | P0 | Opening one card | Tap a player's first row, then tap it again. | It opens on the Buy-in record, the 在桌 line, the wages by rate and the table fee with their boxes, then 合计 with a share icon. The second tap folds it. |
| E-06 | P0 | The 明细 switch | 1. Open one card only. 2. Tap 明细, at the right of 对局总览. 3. Tap it again. | 1. The switch is off. 2. All cards open and the switch is on. 3. All fold. |
| E-07 | P1 | Games without fees | No options on, balanced books. Settle. | Each card is one row, with no line of charges below. It still opens on its Buy-in record and 合计, so 明细 is there. There is no organizer card. |
| E-08 | P1 | Alignment and overflow | A very long player name and a 7-digit chip count. Settle and open the cards. | All amounts (main rows, lines and totals) share one right edge. A long name takes two lines at most without squeezing the numbers, and a long figure goes to a second line inside its card. |
| E-09 | P1 | Touch | On a phone, tap the text of a fee line, the 明细 switch and the handling of a difference. | The whole of each responds, without precise aiming. |
| E-10 | P1 | Colors | View settlement and 详细模式 on a phone in a bright room and in a dark one. | Text is readable. Gray sums, gold notes and red and green amounts are easy to tell apart. |
| E-11 | P1 | The rest of the page | A game with fees. Open the transfers, tap 生成图片, then the share icon on an open card's 合计 line, then 确认结算. | Transfers match the cards' totals. The first image is laid out like the page: the header, every card folded with its line of charges and total, then the transfers. The second is that player's alone, with their Buy-in record, each charge and only their transfers. After confirming, the button reads 修改对局结果. |
| E-12 | P2 | Landscape and tablets | Landscape on a phone, or an iPad. | The layout holds, with no sideways scrolling. |

### F. Data and compatibility

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| F-01 | P0 | Backup round trip | A game with fees, a waiver and a paused clock. Export a backup, restore it on another browser or device on the test link, and open the settlement. | The settlement matches, waivers and times included. |
| F-02 | P1 | Older backups | Restore a backup exported before this release, or an older sample. | It restores without errors (R10). |
| F-03 | P1 | Home screen app update | An older version added to the home screen. Open it. | The update prompt appears. After updating, the new version's 更新内容 opens once, 我的 → the gear icon → 版本更新 shows the new version, and existing games remain. |
| F-04 | P2 | Offline | A game with the clock running. Go offline, switch away from the app and back. | Times show the real elapsed time, not the time when the network dropped. |

### G. Regression

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| G-01 | P0 | Sample games | Restore samples 01–05 and open each. | Results and transfers match `EXPECTED.md`. |
| G-02 | P1 | Insurance | A game with insurance. Work through one hit and one miss with 算保险, the button in the middle tile of the game page. | Each result is added to the insurance seat, and the table balances again once the players' chips are typed in. |
| G-03 | P1 | Collector | Open 积分管理, tap the plan at the top left of the section and pick a 代收人, then another. | The list reads 最优方案, 代收人：the organizer's name, then one line for each player. One tap picks and closes the list. Transfers go through the collector with the right amounts. |
| G-04 | P1 | Settling from the table | Restore sample 07, open it and tap 结算, then 一键离桌并结算. | The dialog says 筹码配平 and 还有 2 人在桌. Everyone leaves and the settlement matches `EXPECTED.md`. |
| G-05 | P0 | The plan a game starts with | Open the settlement of a game with insurance, a table fee, wages or rake on, then of a game with none of them. | The first opens with 积分管理 expanded and the organizer collecting, by name. The second starts with it closed, and a tap opens the optimal plan. |
| G-06 | P1 | The plan after settlement | On a settled game with nothing ticked, change the plan, leave the page and come back. | The plan changes without 修改对局结果 and is still the chosen one on return. Charges and the difference handling stay locked. |
| G-07 | P1 | Leaving the settlement page | On the settlement of a game being settled, with insurance on, tap the 保险 row on the organizer's card, then 返回牌桌 beside 确认结算, and the 保险 row there. | On the settlement page the 保险 row does nothing. 返回牌桌 leads to the game page, where the game can be recorded again and the row opens 算保险. |
| G-08 | P0 | Ticking transfers off | Open 积分管理 on a settled game with several transfers. Tick one transfer, then the box on the plan's line, then that box again. Tick two, leave the page and come back. | Every box starts empty. A ticked transfer is dimmed and struck through. The box on the plan's line ticks them all, and clears them all when all are ticked. The line under the transfers reads 共 n 笔（已收 the number ticked / n）. A rule runs under the plan's line and another over the line with the count. Ticks are kept on return. |
| G-09 | P2 | Sharing a transfer | Tap the share icon on the plan's line and on a transfer. | The first shares the whole game's image, as 生成图片 does. The second shares the payer's own image, or the receiver's when the organizer pays. |
| G-10 | P0 | A plan with a transfer made | Tick one transfer and tap the plan. Clear the tick and tap it again. | With a tick: a dialog titled 不能切换方案 says 存在已完成的转账。取消勾选后才能切换方案。 and the plan does not change. Without: the list of plans opens as usual. |
| G-11 | P0 | Pending until everything is in | Settle a game with several transfers, tick some and open the games list. | Under the transfers a small 返回主界面 opens the games list. The game is listed under 历史对局 with a small gold 未结清 in the top left corner of its row. |
| G-12 | P0 | Complete with the last tick | Tick every transfer and open the games list. | The game stays in 历史对局 and loses its 未结清, without any further step. |
| G-13 | P1 | A game follows its ticks | On a game with every transfer ticked, clear one tick and look at the list. Then tick it again. | 未结清 is back on its row, and then gone again. |
| G-14 | P0 | Before the results are confirmed | Tap 结算 on a game and confirm. On the settlement page open 积分管理, tap a transfer's box and the box on the plan's line. Change the handling of a difference or a charge's box. | Nothing is ticked: 确认结算 comes into view with a gold ring for a moment. The results change, and the transfers follow at once. |
| G-15 | P1 | Nothing to transfer | Settle a game in which nobody won or lost. | 积分管理 says 没有输赢，不需要转账。 and the game has no 未结清 in 历史对局. |
| G-16 | P0 | The games list | Open the games list on its Host side (the switch at the top right) with games at the table, one being settled, settled ones and one with everything ticked. Tap a game in each part. | From the top: 进行中 (n) with the games at the table, 结算中 (n) with the one being settled, then 历史对局. The first two are missing while they have no game. On a first visit all are unfolded. A row reads the currency's mark, the blinds, the options that were on, for a settled game what it came to for the organizer, and at the right the day as 26/11/14 over 周六·21:05. A tap on the figure opens its parts (筹码, 工资, 台费 …) under it. A game at the table opens on its table, and every other game on its settlement page. Fold a part, open a game and come back: the list is as it was left. |
| G-17 | P0 | Changing a settled result | On a settled game with nothing ticked, tap 修改对局结果. Confirm again, tick a transfer, and tap 修改对局结果 once more. Try 取消, then 确定. | The first tap goes straight back to 确认结算. With a tick, a dialog titled 修改对局结果 asks 已有积分转移被记录，是否删除并修改对局结果？ 取消 changes nothing. 确定 clears the ticks and the page shows 确认结算 again. |
| G-18 | P1 | Back to the table | From a game being settled tap 返回牌桌, then open the games list. Do the same from a settled game. | The first is at the table again, under 进行中, and can be recorded. The second shows its table without anything to tap, and stays in history. |
| G-19 | P0 | Narrowing and ordering history | Restore `all.json` and open 历史对局. 1. Tap the period after the title and go through it. 2. With 全部 chosen, tap the currency mark under the title and pick the kangaroo, then all. 3. Tap 筛选 and tick 未结清, a blind level and a ratio; switch 保险 off; make choices until nothing is left. 4. Tap 清除, then 收起. 5. Tap the order icon twice. | 1. The title reads 历史对局 · and the period with its number of games, this month to begin with. The menu lists 本周, 上一周, this month and the last by name (12月, 11月), 近三个月, 近半年, 今年 and 全部, each with its number. 2. The list keeps only the games in that currency. 3. The panel has the rows 未结清, 盲注, 设置 and 比例, each only where there is something to choose. An option switched off under 设置 is struck through and leaves out the games that had it. The button reads 筛选 · n with a gold edge, n being the rows in use, and the count in the title follows. With nothing left the page says 没有符合条件的牌局. 4. 清除 takes every choice in the panel back, and 收起 closes it. 5. Oldest first, then newest first again. |
| G-20 | P0 | Starting a game | Look at the navigation on a phone and on a tablet, on the games list and inside a game. Tap 开局. | The round badge with 开局 under it sits in the middle of the tabs 牌局, 玩家, 工具 and 我的, covers nothing on the bars above it, and opens 开局设置. Inside a game and in setup it is not there, and the four tabs share the bar. |
| G-21 | P1 | Menus in the page | In 开局设置 tap 积分, then 精确到 and 超出部分 under 工资, then 翻牌 and 转牌 beside 保费上限 under 保险. Pick a choice in each, and tap outside an open one. Under 保费上限 pick 自定义, enter 60, then pick 自定义 again. | Each opens a small menu in the page right under the choice, not a dialog, with the choice in force in white and the rest in gray. 积分 lists each currency as its mark and name. A tap outside closes the menu and changes nothing. 自定义 asks for a percentage in a dialog; the line then reads 60%, the menu lists 自定义（60%）, and picking it again opens the dialog with 60. No menu runs off the screen on a phone. |
| G-22 | P0 | Deleting a game | 1. Swipe a row of the games list to the left and tap 删除, then 返回, then do it again and tap 删除. 2. Open a settled game and tap 删除牌局 at the foot of its settlement page. 3. Open a game at the table, then its settings, and look at the foot. | 1. The step opens under the row and says what deleting means. 返回 leaves the game as it was. 删除 takes the row and its figures away. 2. The same step, and then the games list opens. 3. 删除牌局 is there too. A deleted game no longer counts in 我的 or in a player's record. |

### H. Wage units, rounding and time of day

Use a base rate of ¥20, one segment under 根据时间 from 0点（凌晨） with 不截止 at ¥30, and 精确到每30分, unless a case says otherwise.
Cases around midnight need a game played across a real midnight, with the clock running.

| ID | Priority | Case | Preconditions and steps | Expected |
| --- | --- | --- | --- | --- |
| H-01 | P0 | Rounding list | Turn on 工资 and tap the choice after 超出部分. Open the info button beside it. | A menu opens in the page under the choice, with 四舍五入 (in white by default), 向下取整 and 向上取整. The info explains all three, the rule for a unit across two rates and an example. |
| H-02 | P0 | A unit across two rates | 向上取整. A player sits at 23:16 and leaves at 0:13. Settle and open their card. Sample 08, 张伟, shows the same without waiting. | 在桌 0:57:00 or a few seconds more · 计费 1小时00分, then 工资 ¥20/时 × 30分 -¥10.00 and 工资 ¥30/时 × 30分 -¥15.00: the second unit, 23:46–0:16, has 16 minutes after midnight (R4). |
| H-03 | P0 | A tie takes the higher rate | 向上取整. A player sits at 23:45 and leaves at 0:15. Sample 08, 王芳, shows the same. | One wage line: 工资 ¥30/时 × 30分 -¥15.00. |
| H-04 | P0 | The three rounding modes | No segments, 精确到每30分. Players leave after 44, 45 and 59 minutes. Settle under each choice of 超出部分 (返回牌桌, change it in the settings and settle again). | 四舍五入: 30分, 1小时00分, 1小时00分. 向上取整: 1小时00分 for all three. 向下取整: 30分 for all three. A player under 30 minutes with 向下取整 has no wage line and 计费 0分. |
| H-05 | P1 | Time away does not start a new unit | 向上取整, no segments. A player sits 20 minutes, leaves, taps 回桌 later and sits 40 more. | 在桌 1:00:00 or a few seconds more · 计费 1小时00分, with nothing added. |
| H-06 | P0 | Starting inside a segment | 根据时间 22点 to 6点 at ¥40, base ¥25. Start the clock at about 23:00, play an hour and settle. | All time is at ¥40 (R5). |
| H-07 | P1 | A segment with no end | From 0点 with 不截止. Start one game at about 1:00 and another in the afternoon. | The 1:00 game stays at the base rate: the segment begins only at the next midnight. The afternoon game is at the base rate until midnight and at the segment's rate from then on (R5). |
| H-08 | P0 | Another time zone | A settled game with a time segment. Export a backup, restore it on a phone in another time zone, or change this phone's time zone, and open the settlement. | Every wage line and total is the same (R11). The start time in the summary shows in the phone's time. |
| H-09 | P2 | Daylight saving night | In a zone with daylight saving, a segment from 0点 to 6点 on the night the clocks change. | The segment ends when the local clock shows 6:00, an hour earlier or later than usual in real time. |
| H-10 | P0 | The game's settings | A game with insurance, wages with three time segments of which players only sat in two, a table fee and rake. Settle and tap the settings icon in the header. Tap the three dots, then the info icon. | Plain lines open in a box under the header. 保险 has 平分牌算 outs or 平分牌不算 outs and 击中退保费 or 击中不退保费, then odds such as 1赔30 3赔10 8赔3.5 9赔3, followed by three dots. 工资 has the base rate and the two segments used, not the third, then the unit and rounding. 台费 has the amount and minimum time, and 抽水 its rule. The dots open 赔率表 with every outs count. The info icon opens 计费规则 with 工资 and 台费 and their rules, and what time counts. Tapping the settings icon again folds the lines (R12). |
| H-11 | P0 | Earlier games keep their amounts | A game with wages settled on an older version, with its settlement noted down. Update the app and open it. Sample 06 is such a game. | Every wage line and total is unchanged. |
| H-12 | P2 | Carrying a rule over | The latest game was started before PR #81 with 向上取整 on or off. Start a new game. | 超出部分 shows 向上取整 or 向下取整 to match, and the new game is charged by R4. |
| H-13 | P0 | The organizer's card | A game with fees, 明细 off. Settle, then tap the organizer's first row twice. | Under 对局总览 a title row reads 组织者, Buy-in, 筹码, 水上/下 and 金额, then a folded card named by the organizer, with dashes in its first row while they did not play, and a line such as 工资 +¥115.00 台费 +¥200.00, then 合计. Then the players' title row and the players. Open, the card has a row each for 保险 and 抽水 when the game has them, then 工资 and 台费, with a dash for one that brought nothing, then 合计. 明细 opens and folds it with the others. A game where the organizer receives nothing has only the players' title row. |
| H-14 | P1 | Settings by what is on | Settle one game with only wages, one with only insurance, and one with none of the options. Tap the settings icon on each. | The first shows only 工资 and the second only 保险. The third says 这局没有开启保险、工资、台费或抽水。 |
| H-15 | P1 | Two decimals | Settle a game with whole and fractional amounts and open the cards. | Every amount in the cards shows two decimals, such as +¥150.00 and -¥10.00: first rows, detail lines, totals and the folded line. They share one right edge, and the shared image's amounts match. Transfers leave off .00. |
| H-16 | P1 | Columns | A game with 12 and 25 buy-ins, four-digit chips and wins. Settle and open a player's card. | Buy-in counts sit centered under their title, and chips and 水上/下 fit with their separators. The open lines are as close together as the organizer's. |
| H-17 | P0 | The clock stops for settlement | A game with wages and the clock running. Tap 结算 and, if asked, 一键离桌并结算. Wait a few minutes on the settlement page, then tap 返回牌桌. | 时长 and every 在桌 time stay as they were on arrival. Back on the game page the clock shows the same time, paused, and can be resumed. |

## 5. Bug reports

Fill in:

- A title naming the area and the problem, for example "Settlement: organizer total unchanged after waiving a table fee".
- The case ID and the rule broken, for example D-07 / R7.
- Environment: the link, phone model, OS version, browser or home screen app, and the version shown under 我的 → the gear icon → 版本更新.
- Data: ideally a backup exported from 我的 → the gear icon → 导出备份.
- Steps, actual result and expected result.
- A screenshot or recording. For amounts, capture the whole card.

Severity levels are in the [testing README](README.md).

## 6. Exit criteria

- Every P0 case passes, run in full at least once on iOS Safari and once on Android Chrome.
- No S1 or S2 bug is open.
- At least 95% of P1 cases pass, and each one that does not has a decision: fix, accept or defer.
- Settlements for sample backups 01–08 match `EXPECTED.md`.

## 7. Known limitations

These are not bugs:

- Without an account the organizer is called guest.
- The shared images do not carry the game's rules. The whole game's image shows each person's charges by kind (工资, 台费);
  the lines for each rate are in a player's own image.
- A charge can only be waived in full, not changed, and the organizer always receives the charges.
- A clock started late cannot be corrected, so time counts only from when it started.
- The table fee's minimum can only be 5 minutes or none in setup (R3).
- 保险报价先扣除抽水, in the insurance settings, shows 开发中.
- 玩家管理 on the game page opens a notice: 移除、替换和新增玩家的界面还在设计中。 A player is added and removed as B-05 and B-06 say.
- 含费 is on each time a game opens. Only 详细模式 is remembered, for the 50 games opened last.
