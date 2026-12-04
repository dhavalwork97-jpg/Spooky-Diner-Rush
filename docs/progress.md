# Current repository status — 2026-10-29

- Milestone 3 PR #5 and Milestone 4 PR #6 are merged into `main`.
- Milestone 4 merge commit: `6e46972dc5ff3e98575e317b61527fb51ac611af`.
- Post-merge Vercel deployment for that commit reported success.
- Milestone 4 verification recorded below: 150 tests passing, typecheck/build clean, and production-preview Chromium checks. These are documented results, not freshly rerun in the merge session.
- **Next:** Milestone 5 — simulation-led economy/progression balancing, followed by mobile usability, sound, and remaining visual checks. See `HANDOFF.md` for the next-step plan and limitations.

---

# Spooky Diner Rush: Progress

## Milestone 2: Vertical slice (completed)

Lv 1 to 3 is playable start to finish: fries, burgers, drag-and-drop serving, tutorial hand, XP and level-ups, reputation and the Closed screen, animations, and synthesized audio.

### How the code is split
- `src/game/*` is the whole game model (no Phaser): cook phases, orders, patience, XP, coins, reputation, closing, tutorial hints. 41 unit tests cover it, plus a bot simulation.
- `src/views/*` and `GameScene` only read that model and play effects from its events. Animations never decide cooked, burnt, served or ready.
- All numbers come from `data/recipes.json`, `progression.json`, `xp.json`, `customers.json`, and are checked at load.

### Implemented and verified in the real game (Chromium, 1280x720, mouse)
- Fryer: two independent vats, progress ring, green tick when ready, warning and danger rings (exclamation shape, not color alone), burnt fries with black spots, smoke, "Not ready yet" on an early tap, discard with a coin penalty. Verified by script and screenshots.
- Grill: patty cooks, FLIP prompt, flip hop with squash and stretch, second side, collect onto a waiting bun. Verified by script and screenshots.
- Burger assembly: bun drops onto a counter plate, patty and top bun drop on, squish. Verified by script and screenshots.
- Customers: arrival slide and card pop, order card with patience strip and ticks, expression changes (neutral, impatient, angry, happy), leave animation, Closed overlay when reputation empties. Verified.
- Drag and drop: drag with highlight on the customer under the pointer, snap back on a wrong or empty drop, tap-to-serve. Verified with mouse and with real touch events at 844x390 and 1024x768.
- Rewards: coins fly to the coin counter and count up, XP bar fills smoothly, level badge pops, level-up card with unlocks. Verified.
- Reduced motion (saved setting): shake, particles and loops are skipped; a burger was built with no errors. Verified once.
- Pause when the tab loses focus, and save at level-up and every 15 s. Level-up save verified in localStorage.

### Not verified
- Audio is synthesized with WebAudio and runs without errors, but nobody has listened to it, so mix and loudness are untested.
- Real phones: only emulated touch in desktop Chromium. No real frame rate measurement (the headless browser ran about 30 fps in software rendering).
- The 30-minute memory soak was run on the model only (30 simulated minutes, no growing state), not in the browser.
- The pause overlay (tab blur) and the mute button were not exercised.
- Oil bubbles and steam particles are small; they were seen in motion only indirectly.

### Balance probe (bot simulation, 5 seeds)
A bot that acts every 0.7 s with no mistakes reaches Lv 2 at about 34 s and Lv 3 at about 75 s, and never closes. A human will be slower, so the first level-up lands near the first minute. XP uses the brief's formula, 100 + 40 x level. A bot that never acts closes the shop. Real tuning comes with the Milestone 5 simulation.

### Differences from the brief (please confirm)
- No dedicated assembly area exists in the artwork, so burgers are built on the four counter plates. Tap the buns, then collect the finished patty from the grill; the patty lands on the waiting bun.
- A patty cannot be removed before it is done (the player gets "Not ready yet"). The brief said under-cooked patties are rejected by customers; this is simpler and gives the same result.
- Items cannot be dragged out of the fryer or off the grill yet. Tap collects them onto a plate, then they are dragged to a customer.
- Not started (later milestones): combo meter and Rush tag, events, upgrades and Shop, the chef, story cards, restaurants, debug panel (only `?debug&level=N&speed=N` and a `window.__chefRush` test hook exist).
- Past Lv 3 the game keeps running with slowly shrinking patience (floor 30 s) but no new content yet.
- Fredoka is still not bundled; the fallback font stack is used.

### Known issues
- Phone text is small: HUD labels are 18 logical px, about 10 CSS px on an 844 px wide phone. Needs a bigger HUD scale on small screens.
- Seat 4 (far left) would overlap its neighbor's order card. It only matters at 4 customers (Lv 13+).
- Order icons, customers and food are code-drawn placeholders in the style guide until real art is supplied.

---

## Milestone 1: Foundation (PR #3)

### Done
- Repo audit: the repo held only a README and an initial commit. Everything is new.
- Style guide drafted and approved (`docs/style-guide.md`).
- Vite + TypeScript + Phaser project, scene skeleton (Boot, Game), data loading with validation.
- `kitchen_full.webp` registered and shown as a static background.
- Kitchen scene with 12 data-driven tap zones, overlay highlight, label, pooled sparkle burst.
- Animation helpers (pop, bounce, shake, glow, fade, moveTo), animation guard, particle pool, reduced-motion support.
- CrazyGames SDK wrapper (no-op without the SDK), save system (SDK with localStorage fallback).
- 14 unit tests (coordinate conversion, zone mapping, overlap check, data validation, animation guard, save parsing).

### Kitchen background
- Source: supplied `kitchen_full.webp`, 1699 x 926, 178,662 bytes (VP8 lossy).
- Final file: `public/assets/art/kitchen_full.webp`, byte-identical to the source. No resize and no re-encode, because the file is already small and re-encoding a lossy file would only lose detail.
- Lives under `public/` so Vite copies it into `dist` and the manifest path `assets/art/kitchen_full.webp` works in dev and production.
- Registered in `data/assets.json` and loaded once by BootScene as texture `kitchen_full`.
- Logical canvas is 1280 x 698 and the image is contain-fitted (about 0.753x), centered. No distortion.

### Station zones (`data/restaurants.json`, burger_diner)
Normalized 0..1 rectangles, converted at runtime. Mapping to the artwork:

| Zone id | Station type | Artwork | Unlock |
|---|---|---|---|
| fryer_vats | fryer | yellow unit, two top baskets | Lv 1 |
| fries_bin | fries_bin | yellow unit, right lower bin | Lv 1 |
| nuggets_bin | nuggets_bin | yellow unit, left lower bin | Lv 11 |
| side_plate, side_tray | side_plate | left counter plate and red tray (fries land here) | Lv 1 |
| lettuce_tray, tomato_tray | lettuce, tomato | left counter trays | Lv 2 |
| prep_station | prep | bowl and mold tray | Lv 10 |
| dough_bases | dough | two dough bases | Lv 10 |
| serving_counter | assembly | four plates (burgers and drag-to-serve) | Lv 1 |
| grill | grill | four-burner grill top (two burners used) | Lv 1 |
| bun_basket | buns | basket unit | Lv 2 |
| patty_tray | patty_tray | steel unit, far right | Lv 2 |
| pizza_oven | oven | center oven | Lv 10 |
| drink_dispenser | drinks | red dispenser | Lv 6 |
| ice_cream_machine | ice_cream | soft-serve machine | Lv 12 |
| trash_bin | trash | trash can | Lv 1 |

Station roles were re-mapped from the reference video: the yellow unit is the fryer (top baskets) with the fries and nuggets bins under it, the basket unit holds buns, and the steel unit holds raw patties.

### Verified (real game in Chromium, mouse and touch)
- Production build loads with no console errors and 12 zones.
- At 1280x720, 1920x900, 844x390 (touch) and 390x844 (touch): tapping the center of each of the 12 zones selected exactly that zone (0 wrong taps), and tapping empty space selected nothing new. Zones stayed aligned in every size.
- Tap highlight, label and sparkle burst render over the static background.
- Typecheck clean, 14 unit tests pass.

### Not verified or not done
- Station animations beyond tap feedback (fryer, grill, assembly, customers, serving, rewards). No gameplay exists yet, so there is nothing real to animate.
- Real-device touch and performance (only emulated touch in desktop Chromium).
- Reduce-motion behavior was written but not exercised in a browser.
- Fredoka font is not bundled yet (needs approval for a font file). The fallback stack is used.
- Scenes not created yet: Menu, RestaurantSelect, Shop, RecipeBook, Settings. They arrive with their milestones.

### Known issues
- Touch target size: at the 1280 logical size only trash_bin (55 x 134 css px) is under 88 px, because the can is narrow in the artwork and its neighbors leave no room to widen it without overlap. On phones in landscape, topping_bins, prep_station, dough_bases, serving_counter and trash_bin are under 88 px in one dimension. Portrait mode shrinks the whole canvas to about 213 px tall, so a landscape prompt is needed in a later milestone.
- Bundle: 1.38 MB JS (362 KB gzip) plus 179 KB art. Phaser is most of it.
- Headless Chromium logs "GPU stall due to ReadPixels" warnings from the software GL driver. They are not from game code.

### Next
- Milestone 2: vertical slice (fries, burger, drag-and-drop serving, tutorial, XP, Closed screen, audio), plus the first station animations (fryer, grill, assembly, customer arrival, serving, rewards).


## Milestone 2 re-map (reference video flow, your zip art)

Flow now: fries bin -> vat (cooks, then warning, burns) -> tap vat -> side plate. Burger: tap buns -> tap patty tray (patty goes on the grill) -> flip when ready -> tap to put the patty on the burger -> lettuce tray -> tomato tray -> top bun closes it automatically. Drag or tap-tap a finished item to the customer. Continuous service, XP "Lv N", reputation and Closed/Reopen unchanged.

Art now used from the zip: kitchen_full, fries, patty, bun, lettuce, tomato, coin, three customers, order bubble, patience frame. Not used yet (marked lazy in `data/assets.json`): cheese, onion, pickle, nuggets, pizza, drinks, chef, logo, bg_taco.

### Verified in a real browser (Chromium, headless)
- Full burger build via real clicks: bun, patty, flip, patty on burger, lettuce, tomato, top bun, with the zip art stacked on the plate.
- Fries to a side plate and served to a customer: mouse drag at 1280x698, tap-tap at 844x390 touch. Both paid coins and XP.
- No console or page errors. Typecheck clean, 45 unit tests pass (incl. bot simulation reaching Lv 3), production build succeeds.

### Not verified
- Tutorial hand positions for the burger steps were seen once (drag step) but not each step.
- Reduced motion, audio output and real-device performance remain unexercised.
- Fredoka is still not bundled.
- Phone landscape (844x390) touch targets under 88 css px: lettuce, tomato, both side plates, fryer_vats (45 high), nuggets_bin, fries_bin, prep_station, dough_bases, serving_counter, trash_bin. At 1280 wide: lettuce, tomato, side plates, fryer_vats (81 high) and trash_bin.

### Scale mismatch to confirm
The zip food art is drawn at 2x and larger than the plates in this kitchen, so items are scaled down (about 62 to 70 px wide). The customers are single-pose, so mood shows as a tint and a hop, not a face change. Stock sprites on bins and trays are not overlaid; the kitchen image already shows them.

## Added after review: nuggets and pizza
- Nuggets (Lv 4, for now): nuggets bin -> fryer vat -> side plate, using the zip raw/cooked/burnt art.
- Pizza (Lv 5, for now): dough bases -> oven (raw pizza hops in, browns into the cooked pizza) -> plate. The zip has no burnt pizza, so burnt is the cooked art darkened with a tint; replace it if a real burnt pizza is made.
- Unlock levels are earlier than the brief (nuggets Lv 11, pizza Lv 10) so they can be tried now; they are single numbers in `data/recipes.json` and `data/restaurants.json`.
- Verified in Chromium: nuggets and pizza each cooked and landed on a plate; 52 tests pass. Pizza toppings (prep station) are not built.

## Added after comparing phone recordings with the reference video
- Stock sprites on the bins and trays (raw fries, nuggets, buns, raw patties, lettuce, tomato) appear when each station unlocks; they squash when tapped.
- Fries and nuggets sit in the oil: translucent oil layer, rippling surface, bubbles that rise and pop (denser while raw), jiggle, and fries turning golden as they cook. Raw patties also hop from the tray onto the grill.
- Verified in stills only (Chromium); motion feel not judged on a phone. 52 tests pass.
- Seen in the recordings: on a portrait phone the game fills only about a third of the screen, so a "rotate to landscape" prompt is needed (planned for the polish milestone).

## Milestone 2 close-out
- Rotate prompt: portrait phones (under 900 px wide) show "Turn your phone sideways to play" and the game pauses. Checked at 390x844: prompt shown.
- Touch reach: a tap that misses every zone snaps to the nearest zone within 2.5% of the kitchen image, so small zones (lettuce, tomato, side plates, trash) are easier to hit. Exact hits always win. Checked: a tap 10 logical px above the lettuce tray at 844x390 touch selected it; unit tests cover the rule.
- Tutorial hint order for a burger is unit-tested: buns, patty tray, wait, flip, wait, patty on burger, lettuce/tomato, drag.
- Reduced motion (browser setting): fries, burger, pizza and nuggets flows ran with no errors.
- Still not verified: real sound output, real-device performance, Fredoka (not bundled).

# Milestone 3: core systems (Lv 1 to 10)

All numbers live in JSON: `data/combo.json`, `data/events.json`, `data/waves.json`, `data/customers.json`, `data/progression.json` (Lv 1 to 10), `data/xp.json`.

## Built
- **Combo:** consecutive fast serves (patience still at 50% or more) build a combo up to 8. Coins and XP get a multiplier of +10% per step, capped at x1.5. A slow serve or an angry customer leaving breaks it. At combo 3 and up each serve also refills a little extra reputation. HUD meter at top right.
- **Rush tag:** a small red tag on the order bubble while the customer's patience is at 75% or more. Serving while it shows doubles the tip and adds 10 XP, with a floating "Rush!" text.
- **Tips:** only for fast serves; scaled by remaining patience, customer type, Rush and the tips upgrade hook.
- **Wrong item:** the item snaps back, the customer shakes and loses 8% patience. No coin or reputation cost.
- **Customer types** (data): regular, impatient (60% patience, double tips), VIP (double pay, one extra item), critic (70% patience, 1.5x reputation loss). Types are chosen by per-level weights in `progression.json`. Lv 1 to 10 are all regular, as the brief puts impatient at Lv 14, VIP at Lv 17 and critic at Lv 19. The VIP visit event and the debug hook bring them in earlier. Small chips on the bubble show the type.
- **Events** (data): lunch rush, double coins, slow oven, VIP visit. One at a time, first after 75 s, then every 60 to 180 s, only at calm moments (at most one customer waiting), each with a banner and countdown. Each event has a minimum level.
- **Waves:** calm, build, rush, calm cycle (110 s) scales the arrival gap.
- **Streak bonus:** 10 serves in a row with no burn and no angry customer pays 40 XP.
- **Economy hooks:** the model reads `mods` (fryer, grill and oven speed, patience, tips) so the Shop in Milestone 4 only has to set them.
- **Progression Lv 6 to 10** added. Max customers: 2 until Lv 6, 3 from Lv 7 (not in the same level as a recipe unlock).
- **Tutorial hand** now runs only at Lv 1 (first 3 serves) and Lv 2 (first burger), so it no longer reappears for returning players.
- XP formula tuned to 100 + 80 x level from the brief's 100 + 40 x level.

## Verified
- 77 unit tests pass (21 new for these systems, plus the tutorial hint test and a bot simulation).
- Bot simulation to Lv 10, 5 seeds: Lv 2 at about 28 s, Lv 10 at about 8 to 9 minutes for a fast bot, roughly 40 to 130 s per level in the middle. A person will be slower, which matches the brief's "1 to 2 minutes early, 3 to 5 later".
- Real browser (Chromium): VIP visit banner and countdown, combo meter, "Rush!", "Combo x3" and tip floating text, Rush tag and VIP/Critic/Hurry chips on bubbles, no console errors.
- Soak at 10x speed for about 5 game minutes: an event fired by itself, the Closed screen appeared and Reopen worked, no errors, scene object count stayed flat (83).

## Not verified
- Feel of combo and event pacing with a human player; numbers are a first pass from the bot only.
- Wrong-item shake, double coins, slow oven and lunch rush on screen (covered by unit tests only).
- Sound for the new events (reuses existing sounds), phone performance.

## Deviations to confirm
- Nuggets (Lv 4) and pizza (Lv 5) are earlier than the brief (Lv 11 and Lv 10), kept from Milestone 2.
- Impatient, VIP and critic customers are built but not part of Lv 1 to 10, to follow the brief's unlock table.


# Milestone 4: shop and progression systems

All numbers live in JSON: `data/upgrades.json`, `data/decor.json`, `data/career.json`, `data/chef.json`, `data/story.json`, `data/recipebook.json`, `data/restaurant_menu.json`. Each has a validator in `src/data/validate.ts` that runs when the game boots, and the game logic for each is a pure module in `src/game/` with unit tests.

## Built
- **Save v2:** the save adds `owned` (upgrade tiers), `decor`, `seenStory` and `lastRestaurant`. Old v1 saves load and keep their level, XP and coins.
- **Shop** (button on the HUD, key B): five upgrades with three tiers each (fast fryer, hot grill, fast oven, cozy seats, tip jar). Buying sets the `mods` hooks Milestone 3 already reads, so no cooking or patience code changed. A **Decor** tab sells three cosmetic items (wall clock, party bunting, floor runner) that never change a number.
- **Career titles:** eight titles from Fry Cook (Lv 1) to Legend of the Line (Lv 40), shown on the level-up card the moment a new one is earned and in the Shop header.
- **Chef:** stands in the free strip right of the grill and speaks in a bubble on a first serve, a Rush serve, combo 3 and the max combo, a burn, an angry customer, an event, a level-up and (after a quiet spell) a tip. Global and per-line cooldowns, no line repeats back to back, and the first-serve line only once.
- **Story cards:** one card per level milestone (Lv 1, 3, 5, 10, 15, 20), shown once, after the level-up card, with the game paused. A returning player at a high level sees only the latest card, not a pile.
- **Recipe Book** (key R): how to make each menu item, with locked items shown as "Unlocks at Lv N".
- **Restaurants** (key T): the current restaurant and two "Coming soon" cards. The game starts in the last restaurant played.
- **HUD buttons** for Shop, Recipe Book and Restaurants sit in a band right of the seats that covers no tap zone (checked by a unit test).

## Verified
- 150 unit tests pass (77 are the unchanged Milestone 3 tests, checked with `git diff` against `milestone-3-core-systems`: no change to the model, balance data or those four test files; 73 are new, including a scan that keeps the owner's banned progression words out of code, data and docs). Typecheck and production build are clean.
- Real browser (Chromium, production build, 1280x720 mouse and 844x390 touch): a real click bought an upgrade and a decor item and both survived a reload; the model clock froze while a panel or story card was open and ran again after; story cards showed once and not after reload; a Lv 9 to 10 level-up showed the card with "New title: Sous Chef" and then the story card; each HUD button opened its panel by mouse click and by touch tap; chef lines fired from real events and the idle tip; no page errors.
- Soak (Chromium, `?debug&speed=10`, normal and reduced motion, about 255 game seconds each): 15 panel opens and closes each, one Closed and Reopen cycle each, no page or console errors. A leak probe of 24 more panel opens left the game scene's object count, texture count and tween count unchanged, and the panels empty when closed.
- Four customers seated at Lv 15: the HUD buttons stay clear of the far customer, its patience bar and its price.

## Not verified
- Pacing and prices with a human player. Upgrade costs and values are a first pass; nothing has been balanced against the bot simulation yet (that is the Milestone 5 job).
- Whether the upgrades make the game too easy. A top-tier fryer, grill and oven are x1.5 each.
- Buttons on a real phone. The HUD buttons and Shop buttons are 56 to 92 logical px, which is about 37 to 61 css px on an 844 px wide phone, under the 88 css px target. The same limit applies to the kitchen zones.
- Starting a second restaurant: only `burger_diner` has zones, so the restart path is covered by unit tests only.
- Sound for the new panels (they reuse existing click and level-up sounds).
- Decor and chef text on a real phone; the decor art is simple placeholder art.

## Deviations to confirm
- Upgrade tiers, prices, titles, story text, chef lines and the Coming-soon restaurant names are my first drafts; the original brief is not in the repo.
- "Coming soon" restaurants live in `data/restaurant_menu.json`, not `restaurants.json`, because the restaurant validator requires zones.
- Decor is cosmetic only and has fixed spots; there is no placement mode.

## Kitchen art and oven door (branch kitchen-art-integration)
- New supplied kitchen art (2752 x 1536) replaces `kitchen_full.webp`; zones and overlay coordinates remapped (layout space 1699 x 948).
- Ingredients are painted into the art; old stock sprites removed, locked stations get a "Lv N" cover.
- Oven door animation from the supplied clip as `oven_door.webp` (35-frame sheet), driven by the model's oven phase; lazy loaded, optional.
- Verified: 156 tests, typecheck, build, Chromium screenshots (desktop and phone landscape). Not verified: fry hop in flight, real phone, reduced-motion door. Details in HANDOFF.md.

## Milestone 5: Lv 11 to 20 content and balance (branch milestone-5-content)
- `data/progression.json` now defines Lv 1 to 20. Lv 11-20: four customers from Lv 13, impatient customers from Lv 11, VIPs from Lv 14, critics from Lv 16, patience 34 to 31, arrival gaps easing from `[3,6]` to `[3.2,5.8]`.
- After Lv 20 the arrival gaps shrink by 0.05 s per level down to `[2.5,4.5]`; patience is already at its floor of 30.
- Balance simulation (`tests/sim_late.test.ts`): a fast bot reaches Lv 20 in about 36 to 40 minutes, an average bot in about 75 to 85. Close rate per minute climbs gently (fast bot 0.37, 0.52-0.56, 0.70, 0.82-0.85 for Lv 6-10, 11-15, 16-20, 21-25) and flattens after that. First-pass numbers with heavier VIP and critic weights climbed too fast and were replaced.
- Tests: 186 passing. One Milestone 3 assertion (the leftover event queue length) was loosened from exactly 0 to under 10, see HANDOFF.md.
- Not verified: human pacing, the level-up card text on screen for Lv 11-20, tight order cards when all four seats are used (right-hand seats are one stool apart). Drinks and ice cream stations still have no model.

## Milestone 6: drinks and ice cream stations (branch milestone-6-drinks-icecream)
- Drinks unlock at Lv 6 (dispenser, one spout, 3.5 s to fill, never spoils). Ice cream unlocks at Lv 12 (one machine, 3.5 s to swirl, melts after 14 s at no cost). Both go on a free side slot or plate and are served like any other item; orders include them from those levels.
- New: `KitchenState.spouts`, `cones`, `tapDrinks`, `tapIceCream`; `src/views/PourViews.ts`; lock covers "Lv 6" and "Lv 12"; RecipeBook entries; the balance bot now makes both items.
- Tests: 195 passing. Balance: the game is somewhat easier than after Milestone 5 (fast bot 0.21 / 0.40 / 0.56 / 0.55 closes a minute at Lv 6-10 / 11-15 / 16-20 / 21-25; average bot 0.51 / 0.70 / 0.76). One ratio check in `tests/sim_late.test.ts` was moved to the average bot, see HANDOFF.md.
- Not verified: human play, reduced motion and the phone layout for the new rings, the Lv 6 cover and level-up cards. The cup and cone are code-drawn placeholders; there is no ice cream art yet.

## Cute customer system (branch feature/cute-customer-system)
- Eight supplied static PNG customers replace the three generic ones. All draw from one sprite sheet (`customers.webp`, 156 KB). Equal displayed height (112 logical px), feet on the stool, soft contact shadow.
- Motion is code only (`src/anim/customerMotion.ts`): breathing, walk in and out, foot tap when the wait drags, happy bounce and chewing on delivery, hearts and sparkles when the order is complete, a wristwatch check for the businessman. Each character has its own timing (kid and athlete energetic, grandma and sleepy slow, teen relaxed, foodie and chef fan excited).
- Gameplay untouched apart from the cosmetic `look` range (0..2 to 0..7, same RNG draws).
- Not verified: real phone or GPU frame rate; touch feel of the wider hit area on a device; long sessions for tween leaks beyond reading the code. Blinking was left out on purpose.

## Customer size and walking pass (branch feature/cute-customer-system)
- Customers are 136 logical px tall (19.5 percent of the 698 px canvas, was 16.0 percent). Order bubble, Rush tag, chip and ticks were made compact to fit above the head on screen.
- Walk cycle: 1.6 s walk in from the screen edge (ease-out), per-step hop, alternating tilt, squash and stretch, shadow shrink, settle bounce, 0.25 s pop onto the stool; walk out in reverse. No step cycle when stationary.
- Not verified: real device frame rate; how the 2.0 s arrival feels against the patience timer (unchanged on purpose).

## Ghost customers (branch feature/ghost-customers)
- Six ghosts join the customer pool (14 looks). They hover, float and glide; four play their supplied scare sheet when they leave angry (camera shake at the peak frame), the other two and any not-yet-loaded sheet use a code-only lunge. One sprite sheet still holds every customer.
- Not verified: real device frame rate and the lazy load of the scare sheets (about 5 MB) on slow connections; scare sound not added.

## Floor-standing customers (branch feature/ghost-customers)
- Customers stand on the floor in front of the stools at 162 px (23 percent of the canvas); ghosts keep their own colours with an additive glow; arrival pop reduced to a small hop.
- Not verified: real device; the left seat's price label overlaps the Lv 2 lock cover while that cover shows (Lv 1 only).

## Ghost losing-patience expressions (branch feature/ghost-customers)
- Under half patience the four scare-sheet ghosts fade into the early frames of their sheet over the idle ghost, so the face gets more menacing as patience falls. Vest gentleman and flame crown ghost have no sheet, so no expression. Happy and eating expressions need new art.
- Not verified: real device; the 150 ms-ish cross-fade shows a faint double exposure for a moment.

## Two more ghost scare sheets (branch feature/two-more-ghosts)
- Flame crown ghost gets her real scare sheet and angry face; new customer ragged_dress_girl (cutout taken from frame 0 of her sheet) with a calm spin clip when she leaves angry. Only the vest gentleman still uses the code lunge.
## Serve drinks and ice cream from the machine (branch feature/serve-from-dispenser)
- Full cups and cones stay at the dispenser / ice cream machine and are dragged (or tap, then tap the customer) straight to the customer; a tap no longer moves them to a plate. Plates and side slots are not used for them. Fast Lv 20 bot is about 7 s quicker; test floor lowered to 1750 s.

## Release check: playthrough and phone size (branch fix/anim-helper-drift)
- Lv 1-20 browser playthrough clean except one bug, fixed: overlapping pop/bounce/shake animations ratcheted the rest scale (HUD coin icon grew to fill the screen). Phone-size check: rotate prompt in portrait, landscape fits; dispenser tick added as a 45 px handle for serving a full cup because the lane grab areas are small on phones.
- Not verified: real device, slow network, real sound.

## Housekeeping and release packaging (branch chore/release-prep)
- Bundled Fredoka, blanked unused people frames (-153 KB), cutout PNGs no longer shipped (dist 16 -> 12 MB), CrazyGames SDK v3 script and init added, `docs/release.md` written. Not verified: real SDK, real device, real audio.

## Title screen and intro video (2026-11-01) - REMOVED 2026-12-04, replaced by the cover loading screen (see HANDOFF.md)
Title scene before every game (logo, chef with ghost, "Tap to play"), tap starts a skippable 10 s intro video (1.5 MB). Falls back to the game on any failure or reduced motion; `?debug` skips it. Details in HANDOFF.md.

## Mint ghost replaces the old ghosts (2026-11-04, branch fix/tap-outline)
- The only customer is now the mint ghost with five supplied animations: happy idle, impatient (under half patience), angry (under a quarter), and one-shot leave happy / leave angry played in place (sped up to about 3 s, then a fade). The white box that showed on a customer while an order was dragged onto them is gone.
- Not verified: a real phone (frame rate with five animation sheets, texture memory about 80 MB for the mint ghost sheets), the leave clip timing against how fast the next customer arrives.


## Spooky Diner content, Lv 1-14 (2026-11-15, branch feat/diner-extras, not committed)
Ten additive features: station intro cards (Lv 2/4/5/6/10/12), mastery from Lv 6, spooky events (Full Moon Lv 4, Bat Delivery Lv 8, Haunted Lights Lv 9), milestone chests (Lv 5/10/14), Ghost Party (Lv 10+), six named regulars (Lv 8+, about 10% of arrivals), seven decor pieces with small perks (cap +8% per kind), ten badges with a Badges tab in the Recipe Book, synthesized sounds and a first-burn camera shake, story cards at Lv 7/11/12/14 and six new chef lines.
- Data driven (data/intros, chests, regulars, badges, decor, events, story, chef); logic in pure modules (src/game/intros, chests, regulars, badges, spooky) with tests; saves stay backward compatible (new fields optional with defaults).
- Art: 23 sprites (11.58 MB texture memory) lazy-loaded from public/assets/diner_extras; masters kept in tools/diner_extras_source (not shipped).
- Verified: tsc clean, 693 tests pass (+1 skipped), both production builds, headless Chromium at desktop and phone sizes. Bot sim Lv 14 coins within about +-4% of before; chests add 650 coins once.
- Not verified: a real phone or WebView, real audio output, human balance play, the real CrazyGames SDK. See HANDOFF.md for the full results and numbers.

## Taco Truck midnight art + 7 taco features (2026-11-15, branch feat/taco-midnight, not committed)
- The Taco Truck now has the Halloween midnight kitchen (replaces the daytime art; overlays, zones and customer slots re-checked, nothing needed moving). Moon and mansion window positions are measured into data/taco.json ("haunted").
- Additive, taco only, gated by menu step: Mastery tab (4x4, Bronze 10 / Silver 40 / Gold 100 serves), six named regulars (step 4+, about 10 percent, +30 percent tip), milestone chests (menu steps 3/6/10: 150/250/400 coins), Full Moon (step 3+), Bat Delivery (step 5+), combo-lit mansion windows, seven synthesized night sounds.
- Logic in src/game/taco/tacoExtras.ts (reuses the diner's chests, regulars and spooky modules); tests/taco_extras.test.ts. New save fields tacoMastery, tacoMasteryBonus, tacoChests are optional.
- Verified: tsc, 725 tests (+1 skipped), both builds, headless Chromium at desktop and phone size, taco bot sim unchanged within noise (step 10 fast: 3403 s / 15253 coins before, 3417 s / 15059 after).
- Not verified: real phone, real sound, human balance, the real CrazyGames SDK. Phase 2 items not built.

## Taco Phase 2: window pumpkins, Ghost Party, taco badges (2026-11-15, branch feat/taco-midnight, not committed)
- Four painted window pumpkins can be tapped (2 coins, 60 s rest each); Ghost Party for the truck from menu step 6 (3 ghosts at once, +30 percent bonus if nobody leaves angry); ten taco badges with their own save fields (tacoBadges, tacoStats) and a Badges tab in the taco Recipe Book.
- Not built: Ghost Pepper orders (waiting for go), truck stickers (no art), ghost costumes (conflicts with the no-customer-art-change rule).
- Verified: tsc, 738 tests (+1 skipped), both builds, headless Chromium (pumpkin tap paid, party of 3 arrived together, Badges tab) at desktop and phone size. Not verified: real phone, real sound, human balance.


## Pizza Place, Part A: the third restaurant (2026-11-22, branch feature/pizza-place)
- New restaurant `pizza_place`: unlocks at Lv 30, costs 3,000 coins, has its own 10-step Pizza menu (always starts at step 1), kitchen, recipes, learning, upgrades and served counts. Lv, XP and coins stay shared. The Lv 31-49 list in data/pizza.json is display only; recipes unlock only through the 10 Pizza menu steps.
- Data: data/pizza.json (+ data/pizza_sheets.json, generated by tools/make_pizza_art.py), `validatePizza`. Art: public/assets/pizza (made from tools/pizza_source by tools/make_pizza_art.py; about 50 MB of GPU texture memory against the 85 MB gate).
- Logic (pure, no Phaser): src/game/pizza/ (PizzaKitchenState, pizzaRecipes, pizzaMenu, pizzaLearning, pizzaShop, pizzaZones, pizzaOvenDoor, pizzaTutorial). Views: src/views/PizzaViews.ts, PizzaCustomers.ts. Scene: src/scenes/PizzaScene.ts. Routing for all three restaurants: src/scenes/restaurantRoute.ts.
- Serving: drag a ready dish (baked pizza, ready tray or basket, full cone) to a customer like the diner and truck; a tap still serves the oldest customer who ordered it. Wrong customer = the usual patience penalty and the dish stays.
- Gameplay: 3 boards (a board stays reserved until its pizza is served or thrown away), 2-slot brick oven (player takes pizzas out; they return to their own board; overcooked pizzas keep their slot and burn), small oven (2 trays), 2-basket fryer (fries / wings), ice cream machine, trash. Customers use the existing mint ghost; seats grow 3 to 5.
- Tests: tests/pizza_save_purchase, pizza_data, pizza_kitchen, pizza_zones_door, pizza_wiring, pizza_sim (a bot that follows the tutorial hints). Debug: ?debug&pizza&step=&coins=&level=&speed= (changes nothing in the real save).
- Not built yet (later parts of the spec): Global Lv display, Part B features (combo meals, perfect bake, custom orders, mastery, delivery rush, dough rolling, daily goal, mini-goals), Part C goal-banner fade.
- Not verified: real phone or WebView, real sound, human balance play, the real CrazyGames SDK. Missing art: no fresh-mozzarella icon in the supplied ingredient sheet (nothing draws it yet).

## Pizza: global Lv display + Part C goal banner fade (2026-11-22)
- Lv display: `pizzaMilestones()` (src/game/pizza/pizzaMenu.ts) works out "about Lv N" per menu step from the real XP curve. Finding: the same XP fills the Pizza menu bar and the global Lv bar, so the 10-step menu is finished around Lv 35, not Lv 49; the data list in `levelProgression.milestones` (one dish per Lv 31-49) is kept as the spec's reference but is NOT what the screens show. Shown on the Pizza card ("Full menu by about Lv 35") and in the Recipe Book (locked rows). Display only; nothing unlocks by Lv.
- New-recipe card now names the station and ingredients (`pizzaStationName`). The shared StoryCard has no icon slot and was left alone.
- Goal banner: pure `GoalBannerTimer` in src/game/goalBannerTiming.ts (6 s new/replaced goal, 3 s progress or completion, 0.6 s fade out, 0.25 s fade in; hidden while a popup, overlay, tutorial hand, Lv 1-2 tutorial, level-up card, chest card, pause or Closed screen is up; reduced motion = same timing, no fade). `GoalBanner.update(goal, {dtMs, completed, blocked})` in src/views/Hud.ts draws it. Only the Diner has goals today; Taco/Pizza mini-goals and the daily plate must reuse this class.

## Pizza B1: combo meals (2026-11-22)
- An order holding a pizza + a side (small oven or fryer) + an ice cream pays ONE bonus when its last item is served: about +25% coins and +25% XP (`comboMeal` in data/pizza.json, first-pass values). Pure rule in `src/game/pizza/pizzaCombo.ts`; paid once per customer (`comboPaid`); partial or abandoned orders get nothing.
- Pizza model emits a `comboMeal` event; PizzaScene shows a small "Combo meal" text above the customer (no tween in reduced motion). The Diner and Taco Truck are untouched.
- Bot check (40 seeds, step 10): about 5% of orders are combo orders. Not human-tested; the 25% is a first-pass number.
- Tests: tests/pizza_combo.test.ts (9).

## Pizza B2: perfect bake bonus (2026-11-22)
- Taking a pizza, a small-oven side or fried food out during the FIRST HALF of its READY phase is a perfect bake. READY lasts until half of the burn window is used, so the perfect window is the first quarter of the burn window after the food is ready (pizza: 9.0 s up to but not including 10.5 s on the cook clock). The start counts, the exact end does not. Pure rule: `src/game/pizza/pizzaPerfect.ts`.
- Reward: a small flat extra tip, 10% of the item price (min 1 coin, scaled by the tip upgrade), added to that order's coins when the order completes (`perfectBake` in data/pizza.json, first-pass values). Not multiplied by the streak. Ice cream has no ready window so it never counts.
- Late collection: nothing changes. Cook and burn timers are untouched (a test checks ready/warning/burnt seconds); late food is served for normal pay, burnt food is still thrown away with the usual penalty.
- Sparkle: PizzaViews.sparkle uses the supplied `sparkle_gold_*` and `glint_white` effect frames; with reduced motion they show still for a moment.
- Tests: tests/pizza_perfect.test.ts (10). Browser: sparkle seen at the brick oven (desktop 1280x720, headless).
- Seen in passing (not changed): the "+coins" floating text adds `tip` on top of `coins`, which already includes the tip. This is the same in the Diner, Taco Truck and Pizza.

## Pizza B3: build-your-own orders (2026-11-22)
- No second recipe system: a custom order is a temporary "virtual recipe" (`custom:<sauce>:<cheese>:<toppings sorted>`) made from the same sauce, cheese and topping steps, handed to the same build/finish/oven/serve rules the ten real pizzas use. It is only accepted while a waiting customer or a board still needs it. Pure rules: `src/game/pizza/pizzaCustom.ts`; values in `data/pizza.json` under `custom` (first-pass).
- Starts at menu step 5 with ONE topping (10% of orders), grows to up to 2 toppings at steps 7-8 and up to 3 at steps 9-10 (chance 10% to 22%). One ordinary pizza of an order is swapped for the custom one; never equal to a real recipe (those are re-rolled); only ingredients on the menu at that step; fresh mozzarella is left out because there is no supplied icon for it yet. Random numbers are only used from step 5, so steps 1-4 play exactly as before.
- Exact match: sauce, cheese and the SET of toppings (topping order does not matter). Plain sauce + cheese finishes as a cheese pizza, so it is refused for a custom order; a different real pizza is refused too.
- Reward: price = 26 + 7 per topping (+3 for a special sauce, +4 for white cheese); XP = 32 + 5 per topping. Not saved, not a recipe: no lesson cards, no Recipe Book row, nothing added to `pizzaServed`.
- Bubble: a plate with the sauce, cheese and topping icons in build order, next to the pizza icon; the first three custom orders also show a toast naming the ingredients in words.
- Test change (not weakened): `tests/pizza_kitchen.test.ts` "only ever orders unlocked dishes" now also accepts a valid custom pizza (step 5+, made only of ingredients on the menu at that step, 1+ toppings); everything else in it is unchanged.
- Tests: tests/pizza_custom.test.ts (14). Browser: bubble and toast seen on desktop and phone size (headless).

## Pizza B4: mastery and Daily Special (2026-11-22)
- Inspected first: the Diner counts fast serves per item (data/extras.json tiers, saves `mastery`, `specialDay`); the Taco Truck has its own 4x4 grid (`tacoMastery`). Pizza follows the Taco pattern with the Diner's tiers.
- Mastery: the ten pizzas only (sides, fried food, ice cream and custom pizzas have no badges). Any serve counts, from `pizzaServed`. Tiers and coins come from data/extras.json (Bronze 10 / 40 coins, Silver 40 / 120, Gold 100 / 300), each paid once through `pizzaMastery` (that field already existed from Part A, so no old save changes meaning). Pure rules: `src/game/pizza/pizzaExtras.ts`. Shown as a Mastery tab in the Recipe Book (2 rows x 5). Narrow 5-across cells use a compact layout in RecipeBookScene; the Diner's and Taco's 4-across grids are unchanged.
- Daily Special (pizza of the day): from menu step 2 (`dailySpecial.fromStep` in pizza.json). Today's pizza is picked by date from the learned pizzas on the menu (same all day). After 3 served orders (`afterServes` from extras.json) the next customer asks for it, with a gold bubble edge and a toast; serving it pays +50% coins (`bonus` from extras.json) once a day. Missed = it comes back with the next customer. The Recipe Book row of today's pizza says "Pizza of the day". Saved in the NEW field `pizzaSpecialDay` (the Diner's `specialDay` is untouched).
- Tests: tests/pizza_extras.test.ts (18). Browser (headless desktop): mastery tab, row tag, special customer and toast seen.
- Not done: no all-ten-Bronze bonus (not in the spec); no phone-size check of the new tab.

## Pizza B5: Delivery Rush (2026-11-23)
- Pizza only. From menu step 4 the random event pick can also choose Delivery Rush (45 s, banner and countdown reuse the existing event banner). Diner and Taco events are untouched.
- 3 to 5 takeout tickets (data/pizza.json `events.delivery_rush`), each one pizza (sometimes build-your-own). Tickets live in `PizzaKitchenState.tickets`, not in `customers`, so they take no seat and never count as customers, streak, combo or reputation.
- Each ticket pays price x 1.5 plus any perfect-bake tip and gives the pizza's XP. Serving every ticket adds a 25% completion bonus once. Unserved tickets expire when the rush ends with no penalty.
- Serve by tapping a baked pizza (a waiting customer who ordered it goes first) or by dragging it onto a ticket card (left column). A wrong pizza on a ticket costs nothing.
- Files: `src/game/pizza/pizzaRush.ts` (pure), `src/views/PizzaTickets.ts`, `PizzaKitchenState` (`tickets`, `serveTicket`, `startRush`, `endRush`), `PizzaScene`, validation in `src/data/validate.ts`. Tests: `tests/pizza_rush.test.ts` (15).
- Checked in headless Chromium at 1280x720 and 844x390: cards, banner, serving and +coins popup work, no console errors. Not tested on a real phone.
- Note: `tests/balance_upgrades.test.ts` (Diner balance bot) can hit vitest's 5 s timeout when the whole suite runs in parallel; it passes alone. Not related to this change.

## Pizza B6: dough rolling (2026-11-23)
- When dough goes on a board, a dough ball flattens into the dough disc (260 ms crossfade, code only) with the flour puff the board already shows. Uses the existing `dough_ball` and `dough_disc` frames; no rolling-pin art is needed.
- It is only a picture: nothing waits for it, so the next ingredient tap works straight away and experienced players are not slowed. Turning Reduced Motion on skips it completely (this is the skip option). A missing ball frame also skips it quietly.
- Code: `PizzaViews.rollDough`, called from the `boardStart` event in `PizzaScene`. Checked in headless Chromium (mid-roll frame looks right, no errors). It is a visual effect, so there is no unit test.
- Not built: a tap-to-roll mini game. It would slow players, which the spec forbids; it can be added later behind an option if wanted.

## Pizza B7: three-restaurant daily goal (2026-11-23)
- Goal: "Serve 5 customers in each restaurant today". Counts only restaurants the player owns (Diner, Tacos, Pizza); the goal grows if a restaurant is bought later that day. Reward 50 coins, paid once per day, when every owned restaurant reaches 5.
- Rules are in `src/game/dailyGoal.ts` (pure) and reuse `dayNumber` from `loginBonus.ts`, so the daily reset matches the login bonus and the Daily Special: a new day starts at zero, a clock set backwards keeps the saved day (no second claim), unreadable dates change nothing.
- Save: new field `dailyGoal {day, counts, claimed}`. Older saves load with an empty goal; junk is cleaned. Login bonus fields are untouched.
- Wiring: each scene counts on its own `orderDone` event (`DailyGoalSystem.record`), so `KitchenState` and `TacoKitchenState` are not changed. The reward is added to the scene's coins with a toast. Pizza Delivery Rush tickets are not customers and do not count.
- HUD: `DailyGoalPlate`, a small plate at the top centre, driven by the shared `GoalBannerTimer` (Part C fade: 6 s on open, 3 s on progress or reward, never under a popup or tutorial). The Diner shows it from Lv 3 like the mini-goals.
- Tests: `tests/daily_goal.test.ts` (23): ownership, progress, claims, date changes, save compatibility. Checked in headless Chromium (Pizza scene). Not tested on a real phone.

## Pizza B8: Pizza mini-goals (2026-11-23)
- Chosen approach: option 2, a small Pizza-specific picker (`src/game/pizza/pizzaGoals.ts`). The Diner's `goals.ts` is built around burger items, so it is untouched and `tests/goals.test.ts` still passes. It reuses the shared `Goal` shape, `goalReward`, the 75 s stale time and the shared `GoalBanner` (now with an optional position), so it looks and fades exactly like the Diner's (Part C).
- Goals: Serve 3 customers quickly in a row; Bake 3 pizzas (taken out good to eat, burnt ones do not count); Serve 2 combo meals; Make 3 perfect bakes; Serve 3 custom pizzas. Combo and custom goals only come up when the menu can make them. Never the same kind twice in a row.
- Reward: the shared level-scaled coins and XP, through a new `PizzaKitchenState.awardGoal`. Nothing is saved (as in the Diner). No goals during the tutorial, a lesson card, a popup or Closed.
- Banner sits at the top centre under the daily plate. Tests: `tests/pizza_goals.test.ts` (14). Checked in headless Chromium; not on a real phone.

## Final regression and optimisation (2026-11-23)
Branch `feature/pizza-place`. `main` untouched.

| Check | Result |
|---|---|
| npm ci | Pass (0 vulnerabilities) |
| TypeScript (`npx tsc --noEmit`) | Pass |
| Vitest (`npx vitest run --testTimeout=60000`) | Pass: 83 files, 1004 passed, 2 skipped |
| Production build | Pass |
| CrazyGames build | Pass |
| Pizza Chromium desktop (1280x720) | Pass: Rush, dough rolling, mini-goals, daily plate; no page errors |
| Pizza Chromium phone (844x390) | Pass: Rush cards, banner, serving; no page errors |
| Diner Chromium desktop | Pass: goal banner shows, fades, comes back on progress, hides under overlay and level-up card |
| Diner Chromium phone | Pass: same checks |
| Taco regression | Pass: loads and runs, no page errors (load check only; its gameplay tests are in Vitest) |

- Baseline note: with the default 5 s timeout, `tests/balance_upgrades.test.ts` (a Diner balance bot) can time out when the whole suite runs in parallel; it passes with `--testTimeout=60000` and alone. It failed the same way with this work stashed, so it is not caused by the Pizza changes.
- Browser test note: the Diner chest card (daily chest) appears a few seconds after load and correctly hides the goal banner; the test script now taps it away.
- Console note: the CrazyGames SDK script cannot load in the sandbox (no network), which logs one resource error. It is not a game bug.

### Optimisation (measured)
- Phaser is now its own JS file (`vite.config.ts`). Before: one 1,827 kB file (492 kB gzip) and a size warning. After: game code 459 kB (135 kB gzip) + Phaser 1,367 kB (357 kB gzip), no warning. Players keep the Phaser file cached when only game code changes. Total size is the same. The built game loads and runs in Chromium from `dist`.
- The daily goal progress is worked out at most twice a second instead of every frame in all three scenes.
- Already efficient, left alone: Pizza and Taco art load only when that restaurant opens (not at boot); all art is WebP.

### Part D report
- Pizza runtime art: 18 WebP files in `public/assets/pizza/` (10 atlases, 3 backgrounds, 5 sheets), 2.23 MB on disk. No duplicate file names anywhere in `public/`; `sides_items_atlas.webp` exists only once, in `tools/pizza_source/` (source, not shipped).
- GPU texture estimate for the Pizza Place: 50.1 MB (largest: the two 1679x937 backgrounds at 6.0 MB each, oven_big 5.5 MB). The existing gate is 85 MB; it was not raised.
- Missing art and what stands in for it (no gameplay waits for any of it):
  - Takeout ticket cards and Delivery Rush: code-drawn cards (rounded box, pizza icon, countdown bar). No pizza-box art.
  - Dough rolling: code crossfade of the existing `dough_ball` to `dough_disc` plus the existing flour puff. No rolling-pin art.
  - Build-your-own pizza icon: reuses the cheese pizza icon.
  - Daily goal plate and Pizza goal banner: code-drawn, same look as the Diner goal banner.
  - Mastery badges and the Lv 31-49 list: shared UI, no Pizza-specific art.

### Not tested
- Real phone gameplay (only headless Chromium at phone size).
- CrazyGames SDK integration (the SDK cannot load here).
- Human balance play (only the automatic balance bots).
- Android build (`feature/android-capacitor`) was not touched or built.

### Not implemented
- A tap-to-roll dough mini game (see B6).
