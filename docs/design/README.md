# Visual guide

How Hold’em Knight looks and moves, and why. It collects what the app already does and what the
organizer has asked for across its pages, so a new page starts from the same place as the old ones.

- The brand (logo, icon, wordmark, palette files) is in [`docs/brand/README.md`](../brand/README.md).
- The values themselves are tokens in [`apps/web/src/styles.css`](../../apps/web/src/styles.css). This guide says how to use them. Where the two differ, the stylesheet is right and this guide is fixed.
- Every change to the interface is checked against this guide before it is handed over: see [the visual review](review.md).

The guide is a living document ([ADR 0050](../adr/0050-a-visual-guide-and-a-visual-review.md)). A decision made while reviewing a page is added here in the same pull request, with its date in the [log](#log) at the foot.

## 1. Principles

1. **One hand, at the table, at night.** The app is used on a phone during a live game, mostly indoors in low light. Anything that needs two hands, a long read or a bright screen is wrong for it.
2. **Figures first.** A page leads with the number the organizer came for. Labels are small and gray; figures are large and white.
3. **In place, not on top.** A choice opens where it was tapped: a list under its line, a panel out of its button, a line under its row. A dialog is for typing, or for a list too long to show in place.
4. **Few colors, each with one meaning.** Felt green is the ground, chip gold is the one accent. A color on screen says something: gold is attention or insurance, green is gain, red is loss.
5. **The same thing looks the same everywhere.** A game's row, a menu, a switch are one component each, used on every page. A change to one is a change to all of them.
6. **Rules are not design.** Money, odds and settlement follow the rules of the game in `packages/core`. A display fix changes the display only.

## 2. Color

Dark is the only mode, whatever the device is set to (2026-11-21). Nothing is designed, drawn or checked in a light theme.

### Tokens

| Token | Value | Used for |
| --- | --- | --- |
| `bg` | `#0e1b16` | The page |
| `surface` | `#13241e` | Cards, rows, menus, panels |
| `line` | `#26413a` | Borders, dividers, empty tracks. Also the fill of a chosen chip or pill |
| `text` | `#e7ede9` | Figures, names, whatever is in force |
| `muted` | `#93a59d` | Labels, captions, units, what is not chosen |
| `accent` | `#3f9a78` | Primary buttons, progress, the dealer's wage in charts |
| `highlight` | `#d6b04c` | The one accent: links to act on, amounts still out, the unsettled mark, focus rings, insurance |
| `win` | `#5cc79f` | A gain, with its plus sign. The charge labels on a game's row |
| `loss` | `#ef8a7f` | A loss, with its minus sign. Also what is overdue or set down as a bad debt, with its word |

Use the Tailwind names (`bg-surface`, `text-muted`, `border-line`). A hex value in a component is a defect.

### Google's button

The one exception to the app's colors (2026-11-27, [ADR 0052](../adr/0052-sign-in-with-google-and-a-first-entry-agreement.md)): signing in with Google is in Google's own dark button, as its guidelines for the button ask. Three tokens, `google-fill` (`#131314`), `google-line` (`#8e918f`) and `google-text` (`#e3e3e3`), and the G mark in Google's four colors (`public/google-g.svg`). Nothing but that button uses them, and it uses nothing else: not `accent`, not `highlight`. The label is in the app's own font.

### Chart colors

The four kinds of income keep one color each on every page that charts them:

| Kind | Color | Note |
| --- | --- | --- |
| Insurance | `highlight` | Red (`loss`) where it lost, and drawn the other way round |
| Wage | `accent` | The deeper green |
| Table fee | `table-fee` (`#a9e4c8`) | The lighter green |
| Rake | `rake` (`#6aa9e9`) | The only blue in the app |

They are listed in the order insurance, wage, table fee, rake. `table-fee` and `rake` are tokens in the stylesheet (`bg-table-fee`, `stroke-rake`) that nothing but a chart of income uses.

### Avatar grounds

A player's avatar is the first character of the name in bone on one of six deep grounds, `avatar-1` to `avatar-6` in the stylesheet, which a record falls on by its ID. They are quiet on purpose and carry no meaning; nothing else uses them.

### Contrast

Text meets WCAG 2.2 AA (4.5:1) on both `bg` and `surface`: `text` 13.6:1, `muted` 6.2:1, `highlight` 7.8:1, `win` 7.8:1, `loss` 6.6:1, `accent` 4.7:1. `line` is 1.5:1 and is never text. Color is never the only signal: a loss also has its minus sign, a switched-off option is also struck through, an unsettled game also has its word.

## 3. Type

- **Family:** Archivo Variable for Latin and figures, then the system's Chinese face (PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei). No other family in the interface. The brand's display faces are for the wordmark only.
- **Figures** are tabular everywhere, so columns line up and a running number does not jitter.
- **Sizes**, all from the Tailwind scale:

| Size | Used for |
| --- | --- |
| `text-4xl` semibold | The one headline figure of a page |
| `text-2xl` semibold | Page titles; a figure in the middle of a ring |
| `text-lg`, `text-base` medium | Section headings, a row's leading figure |
| `text-sm` | Body, labels, menus, buttons. The default |
| `text-xs` | Secondary lines: a date's second line, a row's parts, option labels |
| `text-[11px]` | Captions under a figure, chart labels. The smallest size for text that must be read |
| `text-[9px]` | Corner marks only |

- **Long reading text** (the terms and the privacy policy, `LegalText` in `account/`): `text-sm` at a 24px line (`leading-6`) in `text`, in the narrow column of a form (`max-w-md`), so a line holds about 32 Chinese characters or 65 Latin ones and never runs the width of a tablet. Under the title, a muted `text-xs` line with the date it took effect and its version. Each numbered section is a `text-base` medium heading, 24px from the one before, with 8px between its paragraphs; lists are bulleted with muted markers. An email address standing alone is a gold link 44px tall; inside a sentence it stays in the line, gold and medium.
- **Weight:** regular for labels, medium for what is chosen or tappable, semibold for titles and headline figures. No bold, no italics.
- **Money** uses the game's currency format, without needless cents, and the currency's mark (panda, kangaroo) rather than its name. A gain or loss shown as a result carries its sign.

## 4. Space and shape

- Spacing is the Tailwind 4px scale. Pages have 16px side margins, cards 16px of padding, rows 8px between them.
- **Radius:** `rounded-2xl` for a card that holds a section, `rounded-xl` for rows, buttons, menus and inputs, `rounded-lg` for chips and pills inside them, `rounded-full` for dots and round badges. A mark in a card's corner turns with the card's own corner.
- **Borders, not shadows.** A surface is set off by a 1px `line` border. Only something floating over the page (a menu, a panel) has a shadow as well.
- **Touch targets are at least 44px** in both directions. Small text may sit in a larger invisible target; two targets never overlap. One exception, the organizer's decision: the picked players' chips above 开局 stay 20px tall, since each can also be unpicked from its tile or its row.
- **Widths.** Phones first: the layout must hold at 360px, and is judged at 393 to 412px, which is where it is used. Three figure columns in a card fit four digits comfortably, five tightly and six at the limit at 393px; a seventh wraps to the title line and never runs under its neighbor. Tablets get the same pages, centered at a readable width.
- When a line cannot fit, its least important part wraps. Nothing is cut off with an ellipsis unless it is a name.

## 5. Components

Use what exists before making something new. Each is one file under `apps/web/src/components/`.

| Need | Component | Rule |
| --- | --- | --- |
| Page frame | `Page` | Title at the left, on every page. An emblem at the right leads back where a page has no tab of its own. One exception, the organizer's decision: 我的 has no title; its header is who is using the app at the left (avatar, name, a muted line) and at the right the role switch, then a gear: a 44px link to the settings page, lucide `Settings` `size-6` in `text-muted`, pulled out so its icon's right edge meets the cards'. Its title is kept for readers only, and the (i) that tells what the muted line means is on the settings page's account row. Signed in, the header shows the account's name on the avatar of the host's own record, with its number, on both faces. A player's page carries a second line under the name only while the record has no account (分配给账户), starting where the name starts, read with it as a title and its subtitle (3 to 5px between the two texts), with the avatar and the emblem centred on both lines; the name stays where it is without the line, and the header grows by the line only, 64px to 76px (see a record's account, below) |
| Host or Player | `RoleSwitch` | A small pill of two segments, about 30px tall in a 44px target; one tap anywhere flips it. The chosen segment is filled with `line`, in `text` and medium weight; the other is muted. No gold. The role is kept on the device and shared by 牌局 and 我的 |
| 我的 for a Player | `PlayerFace` in `routes/me.tsx`, from `PlayerResults` in `players/` | The host's own results as a player, from their own record (ADR 0051), worked in place: nothing on the face links to their player page. From the header down, as on a player's page: the bar (`FilterBar`: the currency and 筛选, whose panel holds 盲注 and 比例) over everything under it, the 盈亏曲线 card with its days, result and 含费盈亏 tick, the 单局盈亏 card, then a 牌局 card: `HistorySection` in a card frame, folded at first on 全部, its folded heading reading 牌局 · 全部 (3) in the title line of the cards above it (muted `text-sm` 牌局, `·`, the period and count in `text` medium, centred on its 44px row) with the fold chevron at the right; unfolded, the same type (muted `text-sm` 牌局, `·`, the period as a `text-sm` medium menu), with the order and fold buttons where a player's page has them, the title and chevron not moving; its games open with a way back to 我的 (返回我的). The bar and the period are kept on the device (`me.player.view`), the 牌局 card too (`me.history`), the curve's days and tick while the app is open. With no settled game, one plain sentence in a card, and no bar. No payments card: what the host pays or is paid is on the Host face's 转账. While the games are read, invisible stand-ins hold the bar's row, the curve card, the 单局盈亏 card and the folded 牌局 heading at their real heights, as the Host face's cards have; with no settled game, the sentence replaces them. **With games from other hosts** (signed in, a record a host assigned confirmed, and its games read, ADR 0058): one set of the account's own games and those hosts', in the same cards; the bar's panel gains a Host group first, and the 牌局 card lists each game in its played row, tagged with whose it is, without its own bar (未结清 and 设置 read a host's game). Their first read joins 我的's one-second hold with the requests, so the face arrives with them; one that answers later brings the Host group and the rows in then, nothing above them moving. Where they could not be read (offline, failed), the face is the own games alone, with no Host group, and one muted `text-xs` line under the bar, 其他 Host 的牌局需要联网才能查看. Without a confirmed assignment, or while the assignments are not known, the face is as before (2026-11-29) |
| A player's single games | The 单局盈亏 card of `PlayerResults` | The same on every player's page and on 我的's Player face, after the curve: the title line 单局盈亏 · the period as a menu (近5场, 近10场, 本周, 上一周, this month, last month, with counts), and at its right the net of the games shown, `text-xl` semibold `tabular-nums`, signed, green or red by its sign, counting up; where the line cannot hold both, the net drops to a line of its own at the right and never shrinks. Under it one muted `text-xs` line: the games (left out where the title says how many), wins, rate, average, then 工资 and 台费 paid where there are any, joined by ` · `, wrapping rather than cut, and only between items: a label keeps its figure, and each ` · ` goes with the item after it, out of sight where that item starts a line, so no line ends on one. Then the bars. No `text-4xl` figure in this card |
| A choice among a few | `TextMenu` | Text and a chevron; the list opens under it, in the page. The choice in force is white, the rest gray. No radio circles, frames or ticks |
| A saved setting | `ConfigMenu` | One tap switches, with no second confirmation. A dialog only past five saved entries |
| Options that can be on or off | Text switches | On in the option's own color, off gray and struck through |
| Typing a number | `TextField` | A tap selects the whole value. Money fills to two decimals on leaving, odds to one |
| A game in a list | `GameListRow` | The same row on every page that lists games. Its played variant, on 我的's Player face with games from other hosts: the day (11月18日) medium, then whose game in the `OwnTag` pill (我, or the host's name, cut short in the pill while the day never is); under them one muted `text-xs` `tabular-nums` line, `5 / 10 · 1 : 1 · 4小时12分` (the time left out where the game has none); at the right the account's result in chips, `text-[15px]` medium, signed, green or red, muted at zero. The whole row is one link at least 44px tall: an own game opens its settlement, another host's its read-only page, and 我的 is come back to as it was left (2026-11-29) |
| What narrows a page | `FilterBar` | One line, 44px tall, above the cards or the list it narrows, that always fits at 360px: the currency as its mark (both marks for all, on 牌局, where the chip keeps the width of both marks and one mark stands centred in it), never gold; its list reads 熊猫 before 袋鼠 on every page, after 全部 on 牌局, the mark in force on a `line` fill and the others dimmed; then a 1px `line` divider and one 筛选 button, a 36px `rounded-lg` chip on `surface` in a 44px target with a chevron: muted on a `line` border while nothing inside is chosen, 筛选 · 2 in `text` medium on a `highlight` border while two are (what is on is gold). Nothing else stands outside. The button is a disclosure (`aria-expanded`, `aria-controls`): it unfolds a panel in the page right under the line, a `rounded-2xl` `line`-bordered card on `surface` that pushes what is under it down and covers nothing; it closes on the button again or on Escape, focus going back to the button, and stays open while choices are made; left open, it is open again when the page is come back to from a game, while the app is open, so the page returns as it was left. Inside, one group for each filter the page has, in its order, under a muted `text-xs` label: the options as chips that wrap, each at least 44px tall and 44px wide (a one-character option is centred), `rounded-lg`, the chosen one with a `highlight` border and `text` medium, the rest muted on `line`. A single choice is a radio group whose first option is its any (不限; 全部 for Host), chosen while nothing is; 未结清 reads 不限 and 只看未结清; 设置 is a group of checkboxes shown as text switches, an option off muted and struck through with a 1.5px line, and counts as one while any is off. An option with nothing behind it is struck out and disabled. Every choice counts at once; another currency puts the ratio and blinds back to any. While anything is chosen, `× 清除` at the end of the panel puts every group back to its any and leaves the panel open. 盲注 comes before 比例 on every page; 牌局 has 未结清, 盲注, 比例 and 设置, and its own section on 我的 未结清 and 设置; 我的's Player face with games from other hosts has Host first (全部, 我, then each host by the name they show, oldest assignment first; 我 struck out with no settled game of the account's own; two hosts of one name read the record's name in brackets, 老王（阿杰）), whose ratios and blinds offered are that host's. 转账 has the currency chip alone, at the right of its card's title line, its list hung from the chip's right edge, and no 筛选. The panel opens by its grid row (350ms ease-out, 250ms ease-in to close, at once with motion turned down, the chevron too). What was left open is forgotten on signing out or when other books open. An option's name a host chose is cut short inside the panel and read whole. Where the bar narrows a list of games, a reader is told the number of games left as the filters change, politely and unseen. The organizer's decision, 2026-11-29: too much stood outside; the currency and one button stay out, the rest goes in |
| A player | `PlayerAvatar` | Wherever a player is listed. A tap on it opens the player's page |
| The host's own record | `OwnTag` | A small muted pill reading Host after the name, the shape of the guest's sign-in pill but not gold, as it is a fact and not an action. On the own record wherever players are listed: first in the lists a game's players are picked from, in the player list and on its page |
| A transfer made or not | `DoneButton` | An empty box until ticked, at the end of its line. The same on the settlement page and on 转账 |
| Signing in with Google | `GoogleButton` in `account/AuthParts.tsx` | Google's dark button (section 2), the full width of the column, 48px tall, `rounded-xl`: the 18px G at the left of its label, 12px apart, the two centered, `text-sm` medium. Above the email form on sign-in and sign-up, with 或 between them on a `line` hairline either side. Tapped, it is dimmed until the browser leaves. Coming back, a line at the top of the column says what happened: muted for a sign-in turned down at Google, an alert in gold for one that failed |
| Agreeing to the terms | `AgreeField` in `account/AuthParts.tsx` | The 20px box in a 44px target, in `accent`, beside one muted sentence that ticks it when tapped and holds no link. Under the sentence, the terms and the privacy policy as two gold links on a row of their own, each 44px tall, with a muted `·` between (the organizer's decision, 2026-11-27: a link inside a sentence is too small a target). Its issue sits under it all at the column's left edge, in line with the fields' issues, not under the links, where gold on gold could read as a third link (2026-11-27). On sign-up, and on the first-entry step |
| First entry | `FirstEntry` in `account/` | An account that has not agreed to the terms sees this in place of every page but the terms, with the tabs kept: the title at the left with no way back, a muted line with its address, the name prefilled, `AgreeField`, 开始使用, and 退出登录 centered under it as a link |
| Bringing guest records in | `GuestImportCard` in `account/` | On 我的, signed in, under the face, the last card of the page, only while this device's guest records hold something not yet brought into this account (ADR 0053). One title line, muted 游客记录 `·` how many games, with 带进账户 at the right in gold. Tapped, it opens in place as ticked transfers' buttons do: the games, players and settings as rows of a muted name and a count, a muted sentence that the device keeps its records and it needs a connection, then 取消 at the left and 确认带入 at the right, filled green. While it runs both are dimmed and the right one says it is working; failed, a gold alert says only what is known (turned down, so nothing was brought in; or no answer, so all or none, and a retry makes no second copy) and the right one reads 重试. Done, the details close back up as what came of it opens in their place under the title line, so the card changes height as one: a green tick, the games, players and settings added in the confirmation's words and order, and those the account already had, only when there are any; one that adds nothing says 没有新的记录要带入. What opens, fails or is done is brought into view once the fold has settled and the pages read have landed, to the nearest edge and clear of the tab bar, at once with motion turned down. Done stays until the page is left. Focus follows: into the details when opened, back to 带进账户 on 取消, to what came of it when done. Signed in, what is under the face waits for the device's records to be read, so the card arrives with the face; the card plays in once for what it offers, not again when 我的 is come back to (2026-11-27) |
| Records not sent | The dot on 我的, in `AppShell` | Signed in, while any record of the account's books on this device waits to be sent: a 10px gold dot (`size-2.5`, `rounded-full`) centred on the top-right corner of 我的's icon, in the bottom and the side navigation, ringed off it in `surface` (`border-2`) as a line chart's end dot is. It takes no space and is no target; readers hear 有记录未发送 after the tab's label. It appears with `animate-appear` and goes at once. Nothing else at the top of a page says that records wait |
| Settings | `routes/me_.settings.tsx` | Reached from the gear in 我的's header; titled 设置 with the emblem at the right leading back to 我的, whose tab stays lit. Cards as on 我的, 20px apart: a group heading muted `text-sm` 20px under the card over it and 8px over its own, a card with no heading 20px under the one over it. In order: the account card with no heading (signed in: the avatar, the name, a muted line of the own record's number and the address, its (i) right after that line, as it stood after the muted line in 我的's old header, and 改昵称 alone at the right, which opens the rename form in place, then 账户编号 with its copy button under a rule; a guest: the dashed avatar, 游客 with the 登录 pill and 记录仅在本机, its (i) right after 记录仅在本机, the row one link to sign in with the pill as its one sign and no chevron; no link or pill where the app cannot sign in); 我的档案, signed in and only while the account holds a record a host assigned (see My records); 数据 (同步 when signed in, 导出备份 with its (i), 恢复备份 and what came of it, rows split by rules, none over the first); the 语言 row alone in a card with no heading, 20px under 数据; 关于 (用户协议 and 隐私政策 as rows with a chevron, whose pages lead back here); 退出登录 alone in a card, signed in, its step for unsent records opening under it; the version, centred, muted `text-xs` |
| How the account's books stand | `SyncRow` in `account/` | Signed in, the first row of the settings page's 数据 card, above 导出备份, as tall as its rows: 同步 at the left with a muted `text-xs` line under it, 上次同步 and the last read from the account as an absolute time (今天 20:15, else 11月28日 20:15), none if never read on this device. At the right the state in `text-sm`, muted (已全部发送, 发送中, N 条待发送, N 条待发送 · 未联网) or gold for N 条没有发送, and one gold text button 44px tall: 立即同步, dimmed while sending or offline, or 重试 once a record is turned down. A send is told only once it has run 600ms. Where they do not fit, the state wraps under the label, starting at its left edge, and the button keeps its size on the first line. The header's line on 我的 says the state with no count, from the same status |
| A record the account turned down | The refusal alert, `SyncStatus` in `layout/` | At the top of every page of the account's books while the first waiting record is turned down, in the frame of a read failure (`rounded-xl`, `line` border, `surface`, 16px side margins): N 条记录没有发送 in gold, then a muted line naming what it stopped at in the app's words (that game's start and the kind: 牌局, 账目, 保险, 结算, 一位玩家, 一个保存的设置; 删除 before a deletion) and that the records are on this device, with an (i) at its end holding one plain sentence and the answer's code only, as 代码 400; the line's last few characters stay with the (i), whose focus ring is drawn round the icon. 导出备份 (outline) and 重试 (gold text) on a row of their own at the right, each 44px tall; 导出备份 exports from wherever it is. It opens in place and what is under it moves with it, closes the same way backward, and stays put across pages |
| A record's account on the host's page | `AssignEntry` and `WaitingRow` in `players/RecordAccount.tsx`, `UnassignCard` in `players/` | Only for a record of an account's books that is not the host's own, and only once the assignments are read: for a guest, where the app cannot sign in, while they are read and when they could not be, nothing about an account shows. Three states. Not assigned: the second line under the name is 分配给账户, `text-sm` medium gold, one line of text that opens the dialog. The lines are not 44px rows: the pencil and the (i) on the name's line take their targets up into the header's top margin and end where the second line begins, and 分配给账户 takes its own from there down to where the content under the header begins, so the targets meet and never overlap (2026-11-29). Waiting: no second line; at the top of the page's content, above the bar, one row in a `rounded-xl` card: the account's name (truncating) · its code (muted, tabular), and under it a gold `size-2` dot and 等待对方确认 in muted `text-xs`; 撤回 at the right in gold, 44px, acting at once, the row dimmed while it runs and a gold alert under it if it fails. Assigned, which is how a record usually stands: nothing more on its page; the header is the one every page has, with no second line (the organizer's decision, 2026-11-29). The host reads the account and ends the assignment on the edit page the pencil opens, in a card under 保存: 账户 (muted), the account's name, which truncates, then ` · ` and its code, which never does, and under them since when in muted `text-xs` (11月29日 起); 取消分配 at its right, opening in place to be confirmed (section 7), and closing back up once it is done. The pencil's label is 修改玩家 |
| Assigning a record | `AssignDialog` in `players/` | A `FormDialog` titled 把「阿杰 #0001」分配给账户: 对方的账户编号 over an input in `text-2xl` with wide tracking, tabular, upper case as shown, taking focus, and a muted `text-xs` note on where the code is found. Under it one place, as tall as a match, holds at most one thing, so nothing moves twice: nothing under eight characters (unless a character no code has is typed, which is refused at once with what a code is: 0–9 and A–F) or while looking up; else one gold `text-sm` line (not a code, no such account, the own code, an account already holding a record here, no connection, unavailable, or why a send did not go through); or the account found, in a row framed as the waiting row with its avatar, its name and a muted line of its code. A muted `text-xs` paragraph says what the account will read. 发送给对方确认 (Send request) is the dialog's green button, dimmed until there is a match; sent, the dialog closes and the page shows the waiting row |
| A request on 我的 | `AssignmentRequests` in `account/` | Signed in, at the top of both faces under the header, one card for each record a host would assign to the account, oldest first, 12px apart and 12px over the face: `rounded-2xl` with a `highlight` border (attention, not action). The host's avatar (`sm`) beside the title, the host's name medium then 想把一份档案分配给你, wrapping and never cut; a muted `text-xs` line of the record, its settled games and their days joined by ` · `, wrapping only between items; a muted sentence; then 拒绝 (outline) and 确认 (green) in two equal columns, 48px, acting at once and dimmed while either runs. The first read holds 我的 as the guest records' does, for at most a second, the face keeping its stand-ins, so the cards arrive with the face and nothing under them moves; a read that fails shows none, and one that answers later brings its cards in then, as after a connection comes back. Done, a card leaves as a confirmed line does; withdrawn meanwhile, it says so for a moment, then leaves |
| My records | `MyRecords` in `account/` | On the settings page, signed in, only while the account holds a confirmed record: a group 我的档案 right after the account card, one row for each host, oldest first, split by rules. The host's name medium with the Host tag, and a muted `text-xs` line of the record and since when; 退出 at the right in gold, 44px, opening in place under its row to be confirmed (section 7). Left, the row leaves; the group goes with its last row |
| A game a player reads | `routes/me_.games.$spaceId.$gameId.tsx` | Another host's game, as the account reads it from its record's copy (ADR 0058), only for a space it holds a confirmed record in; 我的's tab stays lit. It takes the form of the host's settlement page, built from that page's own parts fed from the copy (the organizer's decision, 2026-11-29). The header: the blinds as the title (`GameTitle`), the currency and the blinds' worth beside it (`GameBlindsCash`), and under it the option line in its view form (`GameOptionLine`) without the rake, whose settings icon opens and closes the rules, closed on arrival; the emblem at the right is the 44px link back to 我的, the page's only way back, or to 牌局 where it was opened from there. Opened, the rules are the settlement page's section (`GameRulesPanel`: insurance, wage and table fee in brief, the charges' rules behind the (i)), nothing of the rake, or one muted sentence where none was on. Then the host line (`GameHostLine`): the host's name as 我的 names them (the record's name in brackets where two hosts share one; Host where empty) · the start; where the table was out, at its right end how it was handled as the settlement page words it, in muted `text-xs`, plain text and not a button. Then the three boxes (`GameTiles`): 总 Buy-in from the table's Buy-in, 时长, and 筹码配平 from the chip difference, the first and last switching between cash and chips on a tap as on the host's page (a way of reading, not a function), and 「—」 in a box whose figure the copy does not have. Then the settlement page's person card for this player alone (`ColumnTitles` for players without sorting, one `PersonCard`, open on arrival and folding by its row): their Buy-in record folded as there, each charge line with its switch shown in its state and disabled, a waived one struck through, the split and the insurance lines, 合计, every amount the copy's own. A copy written without its lines shows the row's non-zero figures and 合计, with Buy-ins 「—」 and no switch. Then 我的转账 in a card (`rounded-2xl`, `px-4 pt-1 pb-3`, 12px under the card) of `min-h-11` rows split by rules: 付给 / 付给我, the amount and 未完成 in gold, 已完成 muted with its day, or 坏账 in red; 没有转账 alone where none. Nothing under it. It never shows the Host's card, another player's row or name but the other side of the player's own transfers, the insurance or rake seat, the rake, the host's income, a 明细 switch, a sort, the transfer plan, an image button or anything to change. Not there any more (not assigned, left, reopened, or the account's own space), one muted sentence in a card, 这局现在看不到了, with 返回我的 under it as a gold text link 44px tall (返回主界面, to 牌局, where it was opened from there); offline on a direct open, 需要联网才能查看 and the same link. While it is read, the header's lines, the host line, the boxes, the column titles and the card's frame stand unseen at their heights, said to a reader as being read, with a title for a reader only, so the card does not move when it arrives. A transfer's long name wraps, and its amount and state stay whole at the right (2026-11-29) |
| 牌局 for a Player | `PlayerGames` in `routes/index.tsx`, from `PlayedHistory` in `players/` | Signed in, the settled games the account played, its own and every host's that assigned it a record, as 我的's 牌局 card lists them: the same card, unfolded at first on 全部 and kept on the device (`games-list.played`), each in its played row tagged with whose it is, opening its settlement page or its read-only page, both of which lead back to 牌局 and not to 我的, and the page come back to where it was left. No bar, curve or totals: the rows are in chips. Nothing until the games are read; where other hosts' games could not be read, the muted line 我的 has over the card. Signed out, a guest, or no settled game: one muted sentence, centred, and no stand-in mark. Games in progress stay out (2026-11-29) |
| Help text | `InfoButton` | Explanations live behind the small (i), not on the page |
| Currency | `CurrencyIcon`, `ChipStack` | Marks, not words |

An item in a list that has nothing behind it (an income kind no game had, a filter with no match) is shown struck out and cannot be tapped, rather than hidden: the page keeps its shape.

## 6. Motion

Motion shows where something came from and that a figure changed. It never delays the organizer, and nothing loops except an alarm.

| Kind | Duration | Easing | Example |
| --- | --- | --- | --- |
| Small state change | 150 to 300ms | ease-out | A chevron turning, a color change |
| Opening in place | 250 to 350ms | ease-out to open, ease-in to close, shorter to close | A panel growing from its button, a line unfolding under a row |
| A figure changing | 500ms | ease-out cubic | Count up or down from the value shown |
| A page's figures arriving | about 1250ms in all | ease-out cubic | The total counts up as the ring turns in and the bar runs out, together |
| Leaving a list | 350ms | ease-in | A line confirmed as done closes up and moves off to the right as it fades |

- **A chart builds in the order it is read.** Its line is drawn from the left, the bars grow from the line, and what is written at a bar steps out of it last.
- **Direction means origin.** A panel grows from the button that opened it; a line unrolls from the figure it explains; a chart grows from its baseline. Closing is the same motion backward.
- **Content follows the container.** Lines inside a panel show once it has grown.
- **Things arriving in a list** come a short way into place out of nothing, one after another. Nothing flies across the screen.
- **Layout moves with its content.** When an item is ticked on or off, its part grows or shrinks and what stands on it moves with it; nothing jumps.
- **Once per arrival.** A page plays in when it is opened, and a card plays in again, all of it, when its period, days or filter change: what was already there does not stay put while the rest moves. Coming back to the page from a game, it is as it was left, at the place it was left, with nothing playing again; what changes after that plays as usual.
- **A line added to a chart is drawn in, and drawn back out when it is taken off.** The chart keeps room for it either way, so nothing else moves.
- **Something of no fixed height opens by its grid row.** `animate-unfold` ends at a 4rem height and would cut off anything taller, so a block whose height depends on its text, as the refusal alert, opens by a transition of its grid row from `0fr` to `1fr` with its opacity (350ms ease-out) and closes the same way backward (250ms ease-in); what is under it moves with it.
- **Reduced motion.** With motion turned down on the device, everything is in its final state at once.
- Use `useCountUp`, `useEntered` and `usePlaysIn` from `lib/motion.ts` and the `animate-*` tokens in the stylesheet. A new keyframe is added to the stylesheet with a line saying what it is for. No animation library.

## 7. Order and layout of a page

1. Title, with the emblem or actions at the right.
2. The headline card: what it is of and its period on one line, then the figure. Filters stand in a bar above the cards they govern (`FilterBar`), not in a card's title line; a card's title line keeps its own period. On 转账 the currency alone sits at the right of its card's title line. The figure stands right under that line in every card, at the same place, so the eye finds it by the title and not by whatever chart follows; figures that go with it sit at its right, and a chart starts a clear step below.
3. The breakdown of that figure.
4. Charts or trends, with their own controls inside their card. A card's title sits at its top left: a muted name, `·`, then the period as a menu with the count in brackets. A legend that also filters is a row of chips under it, in the chart's columns, each chip holding its name and its figure, with a clear step of space before the chart.
5. Lists, newest first unless the organizer chose otherwise.

**A card with a tail row leads somewhere; a card without one is worked in place.** A card that is one link ends in a tail row: a 1px `line` rule across the card's inner width, then a 44px row with what it leads to in muted `text-sm` at the left (查看收益, 查看全部 22 笔) and a muted `ChevronRight` `size-4` at the right, part of the card's one link and not a target of its own; the card has no padding under it. A card without one is used where it stands, and holds no link to a page that shows the same. Cards are `px-4 pt-1`, 12px apart, `pb-3` or nothing under a tail row, and the large figure is `text-4xl` semibold on every face.

Fixed orders are kept everywhere they appear: insurance, wage, table fee, rake for charges; the app's own order for currencies; periods from the nearest to the widest (this week, last week, this month, last month, three months, six months, this year, all). A menu of periods or stages shows the number of games behind each choice in brackets.

What the organizer chose (period, filter, order, folded sections) is kept on the device and is there on the next visit. What was unfolded in a list is still unfolded when the page is come back to from a game.

A row that stands for a person or a game unfolds its lines under itself, and the lines lead on to the page that has the whole of it. A row with a single line has that line's control on itself and no chevron.

A tick that would take its line out of the list does not act at once: buttons come out from under the ticked lines, and the lines leave when one is tapped. The one that confirms is at the right, filled green; another thing that can become of the lines is at the left, tinted red where it is a step back. A button that does not apply to every ticked line is not shown. A switch that can simply be switched back still needs no confirmation.

A step back that loses access, as 取消分配 on a record's edit page or 退出 on 我的档案, does not act at once either: it opens in place under its row by its grid row, a muted sentence on what it means, then 返回 at the left (outline) and the step at the right, tinted red (`border-loss`, `text-loss`), both 48px. A step that only takes back what was not yet granted, as 撤回 or 拒绝, acts at once.

**What a page opens on,** before the organizer has chosen anything: this month, panda points where there are any, and no other filter. Charts of periods open on four months.

## 8. Words

- Interface text is in the catalogs under `apps/web/src/i18n`, Chinese first, every language with it ([ADR 0047](../adr/0047-interface-text-in-typed-catalogs.md)).
- Chinese uses 设置 for anything saved or configured, never 配置.
- Where English is longer than the layout allows, the word is shortened or changed. The layout is not changed for it.
- Labels are nouns of two to four characters. Sentences belong behind an (i).

## 9. Do not

- A light theme, or any color outside the tokens and the chart colors. Google's button is the one exception (section 2).
- A second accent, gradients, glows, or shadows on things that do not float.
- A dialog for a choice among a few fixed options, or a second confirmation for a switch that can be switched back.
- Icons where a word is clearer, and words where the app already has a mark.
- Motion that loops, bounces, or makes the organizer wait before they can tap.
- A row, menu or switch built again for one page.

## 10. Known gaps

Things that do not follow this guide yet. A pull request that touches one of them fixes it.

- Type sizes `text-[15px]` and `text-[17px]` are in use beside the scale.
- English has not been read through page by page at 360px.
- Tablet layouts are the phone layouts centered; none has been designed for the width.

## Log

| Date | Change |
| --- | --- |
| 2026-11-24 | First version, from the app as built and the organizer's requests from 2026-11-07 to 2026-11-24 |
| 2026-11-24 | With 转账: the tick as a component, rows that unfold their lines, and unfolded rows kept on return |
| 2026-11-24 | Avatars and their six grounds, with the player's page |
| 2026-11-25 | A card's figure is placed by its title, the same in every card, with a step before its chart |
| 2026-11-24 | A line chart: a few round marks on each axis, shaded to its zero line, green or red by where it ends, a dot at the end; its days are picked in a dialog |
| 2026-11-24 | A chart's line is drawn first and its bars grow from it; the extremes are written at the bars, sliding outward |
| 2026-11-24 | Bad debts: red with its word, two buttons under ticked lines, marks side by side in a row's corner |
| 2026-11-24 | Ticks that remove a line wait for a confirm, lines leave with their own motion, single-line rows carry their control, and what pages open on |
| 2026-11-26 | The table fee and rake chart colors are tokens, `table-fee` and `rake` |
| 2026-11-26 | The picked players' chips keep their 20px; the income chart's span menu kept its width beside its legend (since replaced, see below); long initials in a row are cut short before the name |
| 2026-11-26 | A card's title at its top left, as a muted name, `·` and the period as a menu; a legend that filters in one row under it, one item over each column of the chart |
| 2026-11-26 | A legend that filters as a row of chips, each holding its name and its figure, on a tint of `line` (half) so a muted figure stays readable, with a 16px step before the chart |
| 2026-11-26 | 我的 without a title: who is using the app at the left of its header and the role switch at the right; a guest's sign-in is a small gold outline pill after the name, inside the identity's link |
| 2026-11-26 | The role switch, shared by 牌局 and 我的 in place of two large buttons: two segments, the chosen one on `line`, one tap flips, kept on the device |
| 2026-11-26 | 我的 for a Host: previews of 收益 and 转账 as whole-card links with the income page's ring at a smaller size, then the settings as rows of one card |
| 2026-11-26 | A preview card that shows money names its currency by its mark after the title, muted at 18px (`size-4.5`, as in a game's row), a mark and not a control; a card with nothing to show has none |
| 2026-11-26 | Each preview card on 我的 shows what its page would open on, the view kept there or the page's own defaults, so its figures equal the page's; 转账 also opens on panda points where there are any, as 收益 does |
| 2026-11-26 | 我的 for a Player: the host's own record and its results, two cards in one currency, the curve a whole link and the bars not; nothing under the header until its games are read, as a stand-in would jump. The own record marked by a muted Host tag and listed first in the pickers; the header shows the account's name on its avatar and number |
| 2026-11-27 | Signing in with Google in Google's own dark button, the one exception to the app's colors; the agreement as one component for sign-up and the first-entry step, which stands in for every page until an account has agreed |
| 2026-11-27 | The agreement's links on a row of their own under its sentence, each 44px tall, rather than inside it |
| 2026-11-27 | The agreement's issue at the column's left edge, in line with the fields' issues |
| 2026-11-27 | Long reading text, for the terms and the privacy policy: the form's column, `text-sm` on a 24px line, numbered `text-base` headings, a muted line with the date and the version |
| 2026-11-27 | Bringing guest records into an account: a card on 我的 that opens in place with what will be brought, confirmed as ticked transfers are |
| 2026-11-27 | The guest import done in place: the details close as what came of it opens under the title line, and the card plays in once for what it offers |
| 2026-11-28 | An account's sync: a 10px gold dot on 我的 in place of the line at the top of every page, the 同步 row first in 我的's settings, and the refusal alert naming what it stopped at, with 导出备份 and 重试 |
| 2026-11-28 | The refusal alert opens and closes by its grid row, not `animate-unfold`, as its height is not fixed |
| 2026-11-28 | One filter bar above the cards it narrows, in place of the framed filter that grew into a panel and the funnel on 牌局: chips that count at once, gold while they narrow, a sideways scroll where they do not fit and 清除 at the end; on a player's page one bar narrows the result, the curve and the games together |
| 2026-11-28 | 牌局's filter bar is two rows: the currency, 未结清 and 盲注, then 比例, 设置 and 清除, because five chips and 清除 do not fit one line at 393–412 and 未结清 and 盲注 are used most. 盲注 comes before 比例 on every page, the chip in use is always scrolled clear of 清除, and every currency list reads 熊猫 before 袋鼠 (after 全部 on 牌局) |
| 2026-11-28 | Filter lists are only as wide as their lines need (never narrower than their chip); the currency in force stands on a `line` fill with the others dimmed; an option off in 设置 is struck through with a 1.5px line; on 牌局 the currency chip keeps the width of both marks, so row 1 does not move when the currency changes |
| 2026-11-29 | 我的's two faces worked in place and a settings page: a gear after the role switch leads to 设置 (account, 数据, 语言, 关于, 退出登录, the version), where the header's (i) moved; the Host face's cards end in tail rows, 转账's 待付 on a row of its own, ruled off from the people owing under it; the Player face is the player page's bar, curve, 单局盈亏 and a folded 牌局 card, with stand-ins while read; 单局盈亏 carries its net at the right of its title and one summary line, curve first, on every player's page |
| 2026-11-29 | Assigning a record to an account: the second line under a record's name (分配给账户) while it has no account, the waiting row at the top of its page, the dialog with one message place and a green send, a request card on both faces of 我的 with a gold border, held with the face, and 我的档案 in the settings; a step back that loses access confirmed in place, red at the right |
| 2026-11-29 | An assigned record's page shows nothing of its account: assigned is how a record usually stands, so only what asks for the host (分配给账户, the waiting row) shows there; the account, its code and since when are on the edit page, with 取消分配 |
| 2026-11-29 | A player's games from other hosts: on 我的's Player face, merged with the own games, with a Host group in the filter panel (全部, 我 struck out with no own game, hosts alike told apart by the record's name in brackets) and the played row in the 牌局 card; a muted line where they could not be read; a read-only page for another host's game, whose first card is the settlement page's person card, open, its switches shown and disabled |
| 2026-11-29 | The filter bar is one line on every page: the currency and one 筛选 button, which unfolds a panel in the page with each filter as a group of chips and 清除 at its end. 牌局's two rows go. The organizer decided it after seeing the Host chip and 清除 overlap at 360px |
| 2026-11-29 | A game a player reads takes the settlement page's form, as the organizer decided after the preview: its header with the rules behind the settings icon, closed at first and without the rake, the host line with the handling as plain text, the three boxes from the copy's table Buy-in and chip difference, switching between cash and chips as on the host's page (「—」 on a copy without them), then the player's own card and 我的转账; the 牌局设定 and 整桌配平 cards go. 牌局's Player face lists the games 我的's 牌局 card does, unfolded, in place of the stand-in, and a game opened there leads back to 牌局 |
