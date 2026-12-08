# ViewMint Predict · Launch Markets

Designed December 2, 2026, from measured data only: data-engine/data/velocity-latest.json (generated December 2, 2026, 04:28 WAT) and the daily snapshot data dated December 1, 2026. Every market resolves on or before December 19, 2026, inside the hackathon judging window. The machine readable copy of this file is markets.json, and hackathon/oracle.js settles each market from the same rules written here. Revised the same day by the market audit recorded at the end of this file: the M1 line was raised and the M3 and M5 markets were replaced, on velocity data generated December 2, 2026, 05:20 WAT.

The oracle for every market is the ViewMint data engine. It checks the watched videos every hour and records each count in data-engine/data/video-history.jsonl, and it takes a daily snapshot of every tracked channel. No market settles from a number a person typed.

**Settlement source update, December 3, 2026 (Bami's ruling).** The history store remains the record and the gate: a market becomes decidable only when a recorded point exists at or after its deadline. The deciding integer itself is now read from the YouTube Data API v3 at settlement time, through the registered connector, so M1 and W3 settle on exact unrounded counts on December 7. For head to head markets the API supplies the end value and the history store supplies the window start base, because the API cannot supply a past count. If an API read fails at settlement time, the oracle falls back to the history deciding point and logs the fallback loudly; every API read used in a settlement is appended to data-engine/data/api-settlement-reads.jsonl.

## Standing market selection rules

Every Predict market, at design time and at any audit, must pass all four rules on measured data only.

1. **Recency.** The video comes from the channel's latest uploads window, the recent videos the daily snapshot carries, not from the all time catalogue. The data pipe returns no upload dates (the upload date field in the snapshot is empty on every video checked), so age is evidenced by the video's position in that window and by first seen timestamps in video-history.jsonl and the new upload records. When a video was already large at its first recorded point, its true upload age cannot be established from our data, and the market file must say so plainly.
2. **Live speed.** The video is moving now, at a measured speed and with measured recent gains in velocity-latest.json and its history points. A video with no measurable recent movement fails, and a headline gain that the hourly series contradicts does not count as movement.
3. **Reachable line.** At the video's current measured pace, the milestone can be reached before the deadline, with the arithmetic shown: views still needed, days left, and the daily pace the line requires, set against the measured paces. A line that needs a pace far above the measured one is fantasy and fails. A line the measured pace crosses almost at once is already decided and fails the same way.
4. **Doubt.** The outcome is honestly uncertain today. If every measured pace points one way, the market is not a market, whatever its other merits.

## Test market T1 · the proof cycle market

**Question.** Will the Crime Zone video "She Solved A Murder While Sitting In Traffic" stand at or above 500,000 views at the recorded check of December 2, 2026, 00:51 WAT?

**Why this shape.** The full cycle needs one market that can settle on data that already exists, so the oracle half of the cycle can be proven end to end today. The on chain half (create, trade, resolve, claim) runs through the pm-AMM once the integration route is approved; see the build log.

**Resolution rule.** The recorded point for video gPQamtkft9k in data-engine/data/video-history.jsonl at the deadline check decides. YES when its views are at or above 500,000, NO when below.

**Settled by the oracle in this run.** The recorded point at that check is 501,698 views. Outcome: YES.

## Market M1 · Crime Zone

**Question.** Will the Crime Zone video "She Solved A Murder While Sitting In Traffic" reach 750,000 views by December 7, 2026?

**Where it stands.** 514,758 views at the latest recorded point, December 2, 2026, 05:20 WAT. It gained 40,758 views in the last 24 hours, was moving at 2,541 views per hour at the last check, and its pace over the last 12 hours of its series runs near 69,281 views a day. The video sits third in the channel's latest ten uploads in the December 1 snapshot, between items dated November 20 and November 16 in their titles, so it belongs to the recent window. The line was raised from 650,000 at the December 2 audit: at the old line the market needed only 23,411 views a day, about a third of its 12 hour pace, and would have been decided almost at once. At 750,000 it needs 235,242 more views in about 5.8 days, about 40,722 a day, almost exactly its last 24 hour pace. If the push holds, it clears near the deadline; if the pace halves, it lands near 630,000 and fails. The answer is genuinely open.

**Resolution rule.** Deadline December 7, 2026, 23:59 WAT. The first recorded point for video gPQamtkft9k in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 750,000, NO when below. The settling field is views in that history record.

## Market M2 · Mysterious 7

**Question.** Will the Mysterious 7 video "Woman Kills Roommate, Keeps His Head In A Soup Pot For 6 Years" reach 1,700,000 views by December 10, 2026?

**Where it stands.** 1,558,024 views at its last recorded point, December 2, 2026, 03:20 WAT. It gained 58,024 views in the last 24 hours. The line needs about 142,000 more views in eight days against a recent pace near 58,000 a day that has been slowing as the video ages, so the answer is genuinely open.

**Resolution rule.** Deadline December 10, 2026, 23:59 WAT. The first recorded point for video lHIZBMQyCbw in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 1,700,000, NO when below. The settling field is views in that history record.

## Market M3 · Nature's Moments

**Question.** Will the Nature's Moments video "Ultimate Predators: Lions of the Serengeti (Full Episode) | Wildlife Documentary" reach 250,000 views by December 10, 2026?

**Where it stands.** This market replaced the original M3 at the December 2 audit; the audit section below records why the Explorist market failed. This video is a genuine new upload in our records: the new upload watch first saw it on December 1, 2026, 15:21 WAT at 2,765 views, and it stood at 38,182 views at its last recorded point, December 2, 2026, 05:20 WAT. Its pace over the last four recorded hours runs near 53,490 views a day, over the last eight hours near 55,153 a day, and its last recorded interval ran at 1,925 views per hour. The line needs 211,818 more views in about 8.8 days, about 24,134 a day, roughly 45 percent of its four hour pace. If the pace holds it crosses with days to spare; if the pace falls by more than half, as new uploads often do after their first push, it misses. Reaching the line would also make it the channel's biggest video, above the 220,000 view film that now leads the channel, so the question is honestly open both ways. The video rides the hourly watch for its first two days and the daily snapshot after that, and both are recorded in the same history file the oracle reads.

**Resolution rule.** Deadline December 10, 2026, 23:59 WAT. The first recorded point for video gvj-aQo0uRk in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 250,000, NO when below. The settling field is views in that history record.

## Market M4 · Ho Young Won

**Question.** Will the Ho Young Won video "I Switched to the Fold 8 and Now I Can't Go Back" reach 1,150,000 views by December 12, 2026?

**Where it stands.** 1,099,312 views at the check of December 2, 2026, 04:28 WAT. It gained 99,312 views in the last 24 hours, much of it in one strong jump, while its last hourly speed read 113 views per hour. The line needs about 51,000 more views in ten days, which its jump days clear easily and its quiet days miss, so the answer is genuinely open.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. The first recorded point for video GgKA9Qp-QYs in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 1,150,000, NO when below. The settling field is views in that history record.

## Market M5 · DerangedDoomer

**Question.** Will the DerangedDoomer video "I Watched The Worst New Indie Animation So You Don't Have To" reach 815,000 views by December 12, 2026?

**Where it stands.** This market replaced the original M5, a bet on the channel average, at the December 2 audit; the audit section below records why the average market failed. This video stands at 789,666 views at the latest recorded point, December 2, 2026, 05:20 WAT, sits fourth in the channel's latest ten uploads in the December 1 snapshot, gained 2,666 views in the last 24 hours, and its pace runs near 2,535 views a day over the last 12 hours of its series and 2,112 a day over the last six. The line needs 25,334 more views in about 10.8 days, about 2,351 a day: 88 percent of its last 24 hour gain and 93 percent of its 12 hour pace. It clears if the steady pace simply holds, and misses on any real stall, so the answer is genuinely open. One honest limit: the video was already at 787,000 views at its first recorded point on December 1, so its true upload age cannot be established from our data; its place in the recent window is what the snapshot proves.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. The first recorded point for video n-eAM9jkiEI in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 815,000, NO when below. The settling field is views in that history record.

## Audit · December 2, 2026

All five launch markets were tested against the four standing rules on the data in data-engine/data (velocity-latest.json generated December 2, 2026, 05:20 WAT, video-history.jsonl, new-uploads.json and the daily snapshot dated December 1, 2026). Bami's concern going in: that the videos had been picked as the biggest video of each channel, possibly old, rather than recent and moving. The concern proved partly right. Verdicts:

**M1 Crime Zone · CHANGED, same video, line raised 650,000 to 750,000.** Recency passes: third in the latest ten, between titles dated November 20 and November 16. Live speed passes: 2,541 views per hour, 40,758 gained in 24 hours, about 69,281 a day over the last 12 hours. The old line failed rules 3 and 4: it needed 23,411 views a day, about a third of the 12 hour pace, and at that pace the question settled itself within about two days. The new line needs about 40,722 a day, almost exactly the last 24 hour pace, which restores the doubt.

**M2 Mysterious 7 · KEEP.** Recency passes with a stated limit: third in the channel's latest ten, so it is the recent window's own breakout and not a catalogue pick from outside the window; but it was already at 1,400,000 views at its first recorded point on November 30, so its upload age cannot be proven from our data. Live speed passes: 1,817 views per hour, 61,661 gained in 24 hours. The line needs 138,339 more views in about 8.8 days, about 15,762 a day. The video is decaying hard, from an early pace near 129,200 a day to about 36,938 a day over the last six hours: if the decay continues it falls short, if the pace flattens anywhere near its recent level it clears. Doubt is genuine.

**M3 Explorist · SWAPPED to the Nature's Moments new upload.** The original failed three rules. Recency: seventh in the latest ten with six newer uploads ahead of it, first recorded on December 1 already at 3,500,000 views; it is the window's catalogue giant, exactly the biggest video pick the concern named. Live speed: 270 views per hour at the last check with a peak of 434; the stated 80,954 daily gain is an artefact of snapshot point spacing and is contradicted by every hourly measure, the last 12 hours running near 7,451 views a day. Reachable line: the market needed about 17,267 views a day, more than double the live pace held for ten days; at the live pace it lands near 3,660,000, short of the line. The replacement is designed in the M3 section above. No other Explorist video carries an hourly series, so a same channel swap had no measurable speed to stand on.

**M4 Ho Young Won · KEEP.** Recency passes with the same stated limit as M2: fifth in the latest ten and the window's breakout by far at 1,000,000 views against a next best of 137,000, first recorded on December 1 already at that count, so age is unprovable. Live speed is modest but real: 136 views per hour at the last check, about 5,360 views a day over the last six hours and 5,860 over the last twelve; the stated 99,312 daily gain came in one strong jump and the audit does not rely on it. The line needs 50,570 more views in about 10.8 days, about 4,693 a day: 80 percent of the 12 hour pace and 88 percent of the six hour pace, but above the instantaneous rate. It clears if the recent pace holds and misses if it sinks. Doubt is genuine.

## Wave two · added December 2, 2026

Three more markets, approved by Bami the same day ("add more markets or categories"), each designed against the same four standing rules on the same measured data (velocity series generated December 2, 2026, 05:20 WAT, video-history.jsonl and new-uploads.json). Depth over sprawl: three markets, three new categories, no more.

## Market W1 · Documentary Story basket · category: Format Basket

**Question.** Will the six hourly watched videos of the Documentary Story format basket hold 5,550,000 combined views by December 12, 2026?

**Where it stands.** The Documentary Story basket is a live basket on the site Format Index (stage Spread, 33 channels). Only six of its member videos are measured hourly by the engine, so the market settles on exactly those six, named here: Explorist "The Controversial Rise of Rockstar Games" (r8O7HQB0ICs), JustThoughtLounge "The Secret Life of Caleb Flynn and the murder of Ashley Flynn" (YpUd-REL6w0), Nature's Moments "The Most Dangerous Predators of Kruger" (vIzi8NFfM3A), WILD NATURE "The Most Intense Fights in the Animal Kingdom" (Az2o_ABZZNY), Elli Mac "A Halloween Murder: Rebekah Gay" (bWAorGoMRPI) and Unreal True Crime "A Secret He Thought No One Would Ever Discover" (ZJB07xx94lU). Their latest recorded points sum to 5,330,179 views at December 2, 2026, 05:20 WAT. The line needs 219,821 more views in about 10.8 days, about 20,400 a day. The combined measured pace sits in a band around that figure: the conservative read (Explorist at the audit's corrected pace near 7,451 a day, the others at their recent hourly paces) sums near 30,000 a day, while a halving of the two fastest members brings the sum close to the line itself. It clears if the basket's current push merely holds, and misses if the push fades, so the doubt is genuine. One honest limit, stated plainly: this market prices the basket's six measured videos, not the basket's full catalogue sum shown on the Format Index, because only these six are recorded hourly and a market may only settle on data the engine actually collects.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. For each of the six named videos, the first recorded point in data-engine/data/video-history.jsonl at or after the deadline gives its views, and the six values are summed. YES when the sum is at or above 5,550,000, NO when below.

## Market W2 · Tech It Before You Wreck It against Cold Trace · category: Head to Head

**Question.** Will the Tech It Before You Wreck It video "I bought the VIRAL $25 RETRO Game System (and couldn't believe...)" gain more views than the Cold Trace video "A Betrayal So Cold-Blooded It's Chilling… The Murder of Diana Garbutt" between December 3 and December 9, 2026?

**Where it stands.** Both videos carry full hourly series and neither is used by a launch market. The Tech It video (Db2zWXuj8l8) is gaining at about 18,490 views a day over the last 24 hours, 20,447 over the last 12 and 24,245 over the last six: rising. The Cold Trace video (LqmJ7wihoCQ) is gaining at about 15,927 a day over 24 hours, 14,236 over 12 and 11,288 over the last six: easing. Tech It leads on every recent window, but its surge is young and Cold Trace has held a five figure daily pace for days on a much larger base (532,727 views against 388,924). Over a seven day window either shape can win: the surge holds and stretches, or the surge fades and the steady video takes it. The doubt is genuine.

**Resolution rule.** Window: December 3, 2026, 00:00 WAT to December 9, 2026, 23:59 WAT. Each video's gain is its first recorded point in data-engine/data/video-history.jsonl at or after the window end minus its last recorded point at or before the window start. YES when the Tech It video's gain is strictly greater, NO otherwise.

## Market W3 · Nookrium new upload · category: New Upload

**Question.** Will the Nookrium video "Open World Dark Fantasy RPG - Pale Coins" reach 100,000 views by December 7, 2026?

**Where it stands.** A genuine new upload in our records: the new upload watch first saw it on December 1, 2026, at 781 views, and it stood at 12,520 views at its last recorded point, December 2, 2026, 05:20 WAT, with 15 recorded points in between. Its pace over its whole recorded life runs near 20,141 views a day; over the last six hours it has eased to about 11,120 a day. The line needs 87,480 more views in about 5.8 days, about 15,100 a day, which sits between those two measured paces: it clears if the early pace mostly holds and misses if the easing continues. Reaching the line inside its first week would also make it the channel's biggest recent video by a wide margin. The doubt is genuine.

**Resolution rule.** Deadline December 7, 2026, 23:59 WAT. The first recorded point for video O641ZFRbakE in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 100,000, NO when below.

**M5 DerangedDoomer average · SWAPPED to a video market on the same channel.** The average market failed rules 2 and 3. The channel average has exactly one measured point in our data, 385,750 on December 1, with no measured change (the channel is absent from the November 30 snapshot and its recorded change is null), so its movement could not be shown at all. The line needed the latest eight window sum to grow by 274,000 views in twelve days, about 22,833 a day, while the only hourly measured video in that window adds 2,666 a day, and any new upload before December 13 pushes a 541,000 view video out of the window and enters at its own early count, which can cut the average sharply. The replacement, designed in the M5 section above, keeps the board's healthiest channel in the set on a video whose pace is measured every hour.

## Wave three · added December 2, 2026

Two more markets, born in the market factory (data-engine/marketdrafts.py, drafts in data-engine/data/market-drafts-latest.json generated December 2, 2026, 09:01 WAT) and approved by Bami the same day. Ten factory drafts were rejected by the audit rules and two more approved drafts (D12 and D14) are held by his ruling; only D10 and D13 were minted. Each passed all four standing rules in the factory audit, recorded in the draft file.

## Market D10 · Documentary Story basket, eight videos · category: Format Basket

**Question.** Will the 8 hourly watched videos of the Documentary Story format basket hold 6,925,000 combined views by December 19, 2026?

**Where it stands.** The W1 basket market prices six of the basket's hourly watched videos to December 12. This market prices all eight videos the engine watches hourly, one week further out: Nature's Moments "The Most Dangerous Predators of Kruger" (vIzi8NFfM3A), Elli Mac "A Halloween Murder: Rebekah Gay" (bWAorGoMRPI), Explorist "The Controversial Rise of Rockstar Games" (r8O7HQB0ICs), Nature's Moments "Ultimate Predators: Lions of the Serengeti" (gvj-aQo0uRk), Elli Mac "The Bride Who Vanished on Christmas Eve" (NmxlACrMhgw), JustThoughtLounge "The Secret Life of Caleb Flynn and the murder of Ashley Flynn" (YpUd-REL6w0), WILD NATURE "The Most Intense Fights in the Animal Kingdom" (Az2o_ABZZNY) and Unreal True Crime "A Secret He Thought No One Would Ever Discover" (ZJB07xx94lU). Their latest recorded points at the draft run sum to 5,385,357 views. The line needs 1,539,643 more views in about 17.6 days, 87,359 a day, inside the combined measured pace band of 84,346 to 92,381 a day with a reference pace of 88,057 a day. It clears if the basket's current push holds and misses if the push fades, so the doubt is genuine. The same honest limit as W1 applies: this market prices the basket's hourly watched videos only, not the basket's full catalogue sum, because a market may only settle on data the engine actually collects.

**Resolution rule.** Deadline December 19, 2026, 23:59 WAT. For each of the eight named videos, the first recorded point in data-engine/data/video-history.jsonl at or after the deadline gives its views, and the eight values are summed. YES when the sum is at or above 6,925,000, NO when below.

## Market D13 · Definitely Bored Oranges against Ho Young Won · category: Head to Head

**Question.** Will the Definitely Bored Oranges video "Why Everyone Hates Poppy Playtime Now" gain more views than the Ho Young Won video "I Switched to the Fold 8 and Now I Can't Go Back" between December 3 and December 9, 2026?

**Where it stands.** Both videos come out of the factory's fresh how question signal and carry live hourly series. The Definitely Bored Oranges video (yG8zZ63evgw) stood at 2,050,681 views at the draft run, gaining at a reference pace of 4,097 views a day. The Ho Young Won video (GgKA9Qp-QYs) stood at 1,099,882 views, gaining at 3,865 a day. The pace ratio is 1.06, nearly even: over a seven day window the faster video's small edge can hold, or one strong day for the Fold 8 video takes it. The doubt is genuine. One disclosure, carried from the factory draft: the Ho Young Won video already carries the live M4 market on a different question (its own total by December 12); this is a different question on the same video, and both stand by Bami's ruling.

**Resolution rule.** Window: December 3, 2026, 00:00 WAT to December 9, 2026, 23:59 WAT. Each video's gain is its first recorded point in data-engine/data/video-history.jsonl at or after the window end minus its last recorded point at or before the window start. YES when the Definitely Bored Oranges video's gain is strictly greater, NO otherwise.

## On chain record (created December 2, 2026, Devnet, pm-AMM)

All ten markets were created through the pm-AMM program with a 50 mUSDC seed at an even price, by the authority wallet EXDE3fm4AX82LroHYWD3Byr5LM9vdZDqPdhbAsaaGpXo. The full cycle (create, buy Yes, buy No, resolve from the oracle, claim) was proven first on the dedicated test market recorded under T1 in markets.json.

* M1 · 2qQHZW2psC2rFExdJqRKNFmB2yPwtGNQJo2tfzgNxUWj · create 2JvSMNSAXhj76byrxS1EGXYJKpqYtdmhK1mES2XwrUTmMuqsESE1Wq2RCryECrXz2dd8DQYzNSzvnW4Pdxmx8e5k
* M2 · pddsBUTjFzkd7TjdjhRGNEhS1YAD9i78ikdJmC4JHWY · create 35KVoo44iCYU1p4THkvERqhakbgQysgwN2kRDoyagPnU2PGkLyACDE6CajWs5FJPpFH4Kpegk8VkqTwaftFXnJrc
* M3 · CZ84oPpT92zziVjFJSSwT4enTeQMZ3auk58AUGkb5PYD · create 3JXSYFwrAp3DGa2BmsK4qER1Zj5bjM8Zg9u2pjMRmBkDTF954bqxKR7Fg6tmPjQai7AJqCsrfgVbJ7ssxqAJ7xrM
* M4 · C53S4KyjALWSbM39u8LtzbzJErjm8EPNCmLKKBDqTZSn · create 3G5XQhvckSiwVuuZNqYqBWWwqwetGE7rv4MBqhd67xurLHVvkkwhPm9Mmr62T3jp3aKbEgwsxufmv4n4V25BAecS
* M5 · GEe3C8iowgmAT4ukXSrQ5kWAdeC6RDm16D8XDju9Vwuk · create 3VYJCLf7j4Duvwn3Yi4xHYT1fQfKBw2FGoi13d6hQKJx6T8zh92Z3xo3dnep3zomwHE7dJdnRC9DzwCHeXLrRSpk
* W1 · DzyLDKqge9UkD88P4dGdtX7JRMsfrJSEpanjNxT8DA44 · create 5p9WpUQUkYU8NMZzxfT15fU3jXbRhsnq42A2PZDGyBGfmpFf7h4S85CJbkx8JHGV68XJCPTzJs4evBFeSGn6jiPF
* W2 · 8gom2X3ARjPxxUNLNWWVJaghuux3tBGmPPpS1MFfpx6z · create 2ch36xpUpRHwQbtSfjXaX4qH52pzpmEKbapipscqawtcyQ5Ldf6kNgjuszSAqsCR7yAEXnL3uuB9LBq2XpwiSDwY
* W3 · 5nwJ2AVicQwNpwhJR8KwvZUdCTYYporZVSvqn7HCbWdT · create 2EPmc2CjicchqfqrCx3CDtKUSQ7s94tSr5x8qHKry2pqKjbM2NHoXUL9fLfehQdJNJwX3DPy6ipfHbpV1vox2t2E
* D10 · BS6hF1GCNZt7pJYVMou4HQvPXoqfdNabW1HcPPfVBedT · create 45KPxpF11dW6NisbudQ5cKcJSqyDQsSznoH4ZTVcemTP8PG2zfvmmLJ53froPoqzMmTD5eUVWRSyf1T6jxTJoxmM
* D13 · gQmBrGUcqRtnVSkdkWtebmaiDmNGYePeK4FLM96itaF · create 4VcTERRyxChqR9TqWVMbMe9UpaVYFEFnYTTa9hXJQsQnGJr9Juu45LhGzJDoywu5K6oN4EGYxnAzxmSujWhQbeSf

## Stage three · added December 5, 2026

Nine more markets, created in the exact order ruled by the Chief Product Officer seat the same day (data-engine/data/slate-ruling-2026-12-05.md), on the counted evidence in the Data Engine slate (data-engine/data/proposed-slate-2026-12-05.md). This wave carries out the founder's market direction of the same morning: big topics a stranger already holds an opinion on, at their true size. The three held markets in that ruling (Born in Lore, the STAYAWAKE against Born in Lore race, and World Tour) were not created in this wave; their confirmations are owed by the Data Engine by December 6, 2026 at 14:20 WAT. Every deadline below is 23:59 WAT on the day named, and every market settles by the standing rule written in markets.json: the exact count read from YouTube at settlement time, once the recorded history holds a point at or after the deadline, with the recorded history as the record and the fallback.

## Market N1 · Internet Today

**Question.** Will the Internet Today video "Jensen Huang is a Terrible Liar & Maybe Going to Jail - News Dump" reach 500,000 views by December 9, 2026?

**Where it stands.** 128,830 views at December 5, 2026, 12:20 WAT. Its exact pace across its counted window runs at 135,906 views a day against 51,484 a day over the last six hours, and the line needs 92,800 a day, between the two.

**Resolution rule.** Deadline December 9, 2026, 23:59 WAT. The first recorded point for video _431AilHgjk in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 500,000, NO when below.

## Market N2 · Dr Insanity, the fresh film

**Question.** Will the Dr Insanity video "Psycho Teens Can't Stop Laughing After Torturing Their Friend To Death" reach 6,500,000 views by December 10, 2026?

**Where it stands.** First counted at 20,283 views on December 4, 2026, and standing at 2,272,755 views at December 5, 2026, 14:20 WAT. The line needs 845,000 views a day for five days, far under the current pace, and that is the honest trap: fresh films fall hard, and a film that halves each day lands close to this line.

**Resolution rule.** Deadline December 10, 2026, 23:59 WAT. The first recorded point for video GwEVsaNLV78 in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 6,500,000, NO when below.

## Market N3 · Dr Insanity, the record about to fall

**Question.** Will the Dr Insanity video "How Police Captured The Highway Cop Killer" reach 20,000,000 views by December 11, 2026?

**Where it stands.** 18,666,790 views at December 5, 2026, 14:20 WAT, the biggest counted video in the house records. The line needs 222,200 views a day, close to the full exact pace of 234,277 a day and well above the last six hours at 184,018 a day.

**Resolution rule.** Deadline December 11, 2026, 23:59 WAT. The first recorded point for video lkDiORTwO1A in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 20,000,000, NO when below.

## Market N4 · STAYAWAKE, the CCTV case

**Question.** Will the STAYAWAKE - Crime & Psychology video ""Friendly" Ex-Wife Has No Idea She Was Caught On CCTV" reach 5,750,000 views by December 11, 2026?

**Where it stands.** 4,815,665 views at December 5, 2026, 14:20 WAT. The line needs 155,700 views a day, squarely between the full exact pace of 198,131 a day and the last six hours at 89,405 a day.

**Resolution rule.** Deadline December 11, 2026, 23:59 WAT. The first recorded point for video OBKblA3HpBU in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 5,750,000, NO when below.

## Market N5 · Species, the endings of AI

**Question.** Will the Species | Documenting AGI video "MIT Explains the 12 Possible Endings for AI" reach 18,150,000 views by December 12, 2026?

**Where it stands.** 17,662,172 views at December 5, 2026, 14:20 WAT. The line needs 69,700 views a day against a full exact pace of 75,361 a day and a last six hours pace of 47,831 a day.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. The first recorded point for video FLcrvMfHUJM in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 18,150,000, NO when below.

## Market N6 · More Than Athletes, the NFL story

**Question.** Will the More Than Athletes video "The 'Dumb Jock' Who Outsmarted The NFL" reach 3,100,000 views by December 12, 2026?

**Where it stands.** 2,771,734 views at December 5, 2026, 14:20 WAT. The line needs 46,900 views a day, squarely between the full exact pace of 51,169 a day and the last six hours at 42,396 a day.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. The first recorded point for video Cvf3teLCfNc in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 3,100,000, NO when below.

## Market N7 · Fight Story, the huge fight

**Question.** Will the Fight Story video "Naoya Inoue vs Bam Rodriguez: Two UNDEFEATED Monsters on a Collision Course!" reach 2,050,000 views by December 12, 2026?

**Where it stands.** 1,915,300 views at December 5, 2026, 13:20 WAT. The line needs 19,200 views a day, the full exact pace is 20,103 a day and the last six hours run at 18,423 a day, the tightest doubt on the slate.

**Resolution rule.** Deadline December 12, 2026, 23:59 WAT. The first recorded point for video RlqruunWVgs in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 2,050,000, NO when below.

## Market N8 · Actual Space, the scale of the universe

**Question.** Will the Actual Space video "The true Scale of the Universe – How Big is the Universe? | Space Documentary 2026" reach 1,405,000 views by December 13, 2026?

**Where it stands.** 1,343,862 views at December 5, 2026, 14:20 WAT. The line needs 7,600 views a day, against a full exact pace of 8,470 a day and a last six hours pace of 7,618 a day.

**Resolution rule.** Deadline December 13, 2026, 23:59 WAT. The first recorded point for video 7odTB3nlN6U in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 1,405,000, NO when below.

## Market N9 · TheAIGRID, what the insiders expect

**Question.** Will TheAIGRID video "What AI Insiders Actually Expect In 2027" reach 500,000 views by December 14, 2026?

**Where it stands.** 417,859 views at December 5, 2026, 14:20 WAT, on 80 exact counted points reaching back to December 1, 2026. The line needs 9,100 views a day, a step above the recent pace of 8,843 a day and well under the full window pace of 16,820 a day.

**Resolution rule.** Deadline December 14, 2026, 23:59 WAT. The first recorded point for video buOTDWCIoQg in data-engine/data/video-history.jsonl at or after the deadline decides. YES when its views are at or above 500,000, NO when below.

## On chain record, stage three (created December 5, 2026, Devnet, pm-AMM)

All nine markets were created through the pm-AMM program with a 50 mUSDC seed at an even price, by the authority wallet EXDE3fm4AX82LroHYWD3Byr5LM9vdZDqPdhbAsaaGpXo, in the ruling's exact creation order, and each was read back from the chain after creation (exact name, our authority, unresolved, price 50 percent, end time at its deadline).

* N1 · ETk7G1ZkViyywyfLAvPAnNbVZnaaPzUR3HgeEQjPqoar · create 2Zzrsn8i1Zv3AX8tUF2xR3rqhwSXmgKWRwzw1rT2z4vaHT9AFsYgzLnkU9hha1XDFUGMamoc3baytp83jKYaP6JM
* N2 · BNMUY59bFVVrVF3wc3rmq58oSbNNuHf1rqEcFopzN4g5 · create 4wH4BeRRaEtQBTq61peCLDzbMCiNgn3FLTHVbKLmiookg7vn9ZLut9VhQnakxnW9KKKRjgo5JrTACjrPVMxnR5GT
* N3 · GADQSAEiQXe5DAyKGs9PqdBUHp2ZtsAxAEaLNJiwX9SF · create 2voFVfpSAG12nGTFmW3GQWvC7bQvJimQbhEbCQvv2Muz8Cpe5EGByGeLCgqqh6ZuJzRyfQzfR4uqd6GHaJ4CJpGB
* N4 · J7gC1SDxoMf5vgfn41QZLeymT2AGLvuxyii3JfGa1tx5 · create 2fqDNwHpL9J1cgCLjCP4nAavtiqFiBQR1nYHHbvXxywQJapSpnu2Cci8dFZz1BtdUKyhhPBQ8m91UGNoXnxJAvGK
* N5 · Asu1zhggqwiu9ihszKgC6n4QzF8m6umeXXQK8f2W5xuP · create 4Wg4rHbycPcSJdu749MhjEaKSHTXZZrX79RaJdXAVWRFHuGi8RQbTppbJ9kCbg3YkwzXcpWc6rNnmKazHjmwrDnS
* N6 · 3AokcFyQQB55VBUoDSgFq3NPfuTPYtPVQ6hFoqqYePVn · create 2PieeVv61A8ebRNi8L3ZivZ6QiGRuQNKPtvNzKMbWbw6TGxCFHALUxw2TRFDg8cB6AuoAYkYEhaD2CHArRB9DMvH
* N7 · E6r26i8dDS7qykWjaVQ6DKQreFcAsvtUiffCVj6CbBHR · create adv2dkuL9MsraKesXURdwjqFMztFh6tPXck49Ew92dM8YCiXQpGuSE1iZDm1ccmRcNYmQXFLTzHi9tCLBXPAiWk
* N8 · 8Xo8dmwgJ4S8N9bdzXwJ78rFQ61NYrGNt6naZeGDYeF1 · create fSRzhkiw5azKEB1HDPJbAPUGopgx44YriAUEtcDd3VDjXSgiGZedN8nAnsiG3xbofvtrzX9S6d1wivQFMdf9qvX
* N9 · 21tdCTVZ7EAA7LCAm2N1aWHyt4JWm7q1Xb5xWd6o62dT · create 23s59z3G2sPvjH1QNV217kpT71VEDBUbmrSE9Ai8rzp47UDWNrTfhH8W9Q6UGiDFYxou7E1EZ3VEJ2wcGAUbXHQV

**Bench trade proof.** One real bench trade on the new N1 market through the same road the site panel uses (quote by simulation, send, read the position back): 5 mUSDC bought 9.512099 YES, exactly the quoted amount to the last unit, signature 2V2ovyRcXTTUiz5moL2dvS9KvG6p6LvtR3kWqd5bEQH7ijRbxANBr8Mm8KVad9Bnzf4jg2WRrvZ6vzmCE5qxiHeE. The full record stands in hackathon/client/proof-stage3-bench-trade-2026-12-05-result.json.
