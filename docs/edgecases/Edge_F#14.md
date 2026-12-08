# Edge Case Log — F14: Streaming replay

> Cases found while building F14. See the design doc `docs/plan-feature/F14_streaming_replay.md`
> and `docs/plan-feature/assets/F14/` (`checks/`, the per-step `result.md` files). The checklist
> entry and the architecture section are written when the feature is finished.
>
> This file grows per step: **Step A (the replay server)**, **Step B (the receiving side)**,
> **Step C (the Stream mode on screen)**, **Step D (slow and absent, measured)** and **Step E (the full
> regression and what it found)**, all 2026-12-08. **The follow-up (the moment bridge)**, the same
> day in a later session, is the last section (Case 13).

## Step A — the replay server (`apps/replay_server`)

### Context

- Affected code: `playback/` (`ReplaySession`, `OutboundQueue`, `PlaybackClock`), `recording/`
  (`RecordingLibrary`, `Recording`, `Timeline`), `socket/` (`ReplaySocketHandler`,
  `WebSocketConfig`), `web/SceneController`.
- Everything was run against the **real server** (the built jar, JDK 25) over real WebSockets from
  Node 22, with the real recordings of `scene-0916` and `scene-1077` — and, for the broken-data
  cases, a second server instance on another port reading eight deliberately broken bundles.
- Step check: `checks/a.mts` (40 items — the design doc's "done when" list). The edge script
  `checks/a_edge.mts` (52 items) holds the conditions that check never tried: 30 seeks in one
  burst, pause / play 100 times, speed changes mid-play, opening a scene while another plays,
  seeking exactly onto a keyframe / the end, 4× speed, ten connections at once, 30 connections cut
  without a closing handshake, text / oversized / unreadable / empty messages, scene names that are
  not scene names, the scene list from another origin, a connection that reads nothing for 25 s,
  the recording played eight more times (memory, threads), more connections than allowed, and
  broken bundles.
- `a_edge` was run BEFORE anything was fixed: **7 of 46 items failed** — Cases 1–4 below
  (`2026-12-08_edgeA/before_fixes.txt`). After the fixes: **52 of 52**
  (`after_fixes.txt`: three items were added for the connection limit, and three that could not run
  before — the connection had already been closed by Case 1 — now run), `a.mts` 40 of 40 again,
  JUnit 57 (was 48).
- Everything that failed involved **broken data or hostile input**. With the two good recordings
  nothing failed.

---

### Case 1 — One broken bundle took the whole scene list down, and opening it closed the connection (fixed)

**Symptom.** With one folder whose `index.json` was cut off in the data folder, `GET /api/scenes`
answered **HTTP 500** — for every scene, the good ones included. Sending `Open` for that scene
closed the WebSocket with code 1011 (server error); the browser would have seen a dropped
connection instead of "this recording cannot be opened". The same for a bundle of another format
version, one whose messages were out of order, and one with fields missing.

**Root cause.** `RecordingLibrary.find` let whatever the loading threw escape (a Jackson parse
error, an `IllegalStateException`, a `NullPointerException` from a missing list). The controller
called it for every scene of the listing; the session called it inside the WebSocket handler, where
an uncaught exception makes Spring close the connection.

**Fix.** Loading wraps every failure in one named exception, `UnreadableRecordingException`
(the cause keeps the detail for the log). `usableRecordings()` returns only the scenes that open
and logs the others; the scene list uses it. `ReplaySession.open` catches the failure and answers
`The recording "<name>" cannot be opened.` — the scene that was open stays open. Failures are not
remembered, so a bundle that is made again by `prep_replay.py` works on the next try (tested).

**Why not validate at startup and refuse to start?** A server that will not start because one of
ten recordings is broken is worse than one that serves the nine.

### Case 2 — A data file shorter than its index: one error per missing message (fixed)

**Symptom.** With `data.bin` cut after the third sweep, pressing play sent the three sweeps and
then **37 error messages in two seconds** — one for every sweep that could not be read — while the
clock kept running to the end.

**Root cause.** `offerEntry` caught the read failure, queued an error and returned; the pacer went
on to the next entry, which failed the same way. Errors are "must arrive" messages, so they were
never dropped either (and past 256 of them the connection would have been closed as "not reading").

**Fix.** `offerEntry` returns whether it could read. On the first failure the session **stops
playback** (pauses the clock where it is) and sends **one** error: `The recording could not be
read. Playback stopped.` The connection stays open; pressing play again tries again (and fails
again with one error, if the file is still short). The same path now handles an index entry that
points at a keyframe that does not exist — that used to end the connection (close code 4500) because
the `IndexOutOfBoundsException` was not an I/O exception.

**Not done:** checking every offset of a bundle when it is opened. The scene list therefore still
offers a bundle whose data file is short; the problem shows when playback reaches it. Checking that
`dataBytes` equals the file size at open would catch the common case — left for when it matters.

### Case 3 — An error message echoed 5,000 characters back (fixed)

**Symptom.** `Open` with a 5,000-character scene name was answered with a 5,022-character error.

**Root cause.** The message quoted the name as it came.

**Fix.** Names are cut to 80 characters (plus `…`) wherever they are shown back or logged. The
longest error is now 103 characters. (The name was never used as a path: `find` only accepts an
exact folder name of the listing — `../scene-0916`, `scene-0916/`, an absolute path and a
different letter case are all "no recording named …", tested on the real server.)

### Case 4 — Closing a connection inside "connection established" gave the wrong close code (found while fixing; fixed differently)

**Symptom.** The first version of the connection limit closed the 17th connection from
`afterConnectionEstablished` with 1013 ("try again later"). The client saw **1002 (protocol
error)**, and a JUnit test that expected 1013 failed — leaving its three connections open, which
then failed the next test too.

**Root cause.** Not established. Closing the session from inside the container's "on open"
callback is the likely reason (the close frame goes out before the open has finished), but this was
not traced in Tomcat's code.

**Fix.** The limit moved to where a request can still be refused cleanly: a `HandshakeInterceptor`
answers **HTTP 503 before the WebSocket is opened**. The test now cleans up in `finally`.
The check and the registration of a connection are not atomic, so two requests arriving in the same
instant can both pass at 15 open connections; for a one-user tool this is accepted.

---

### Added without a failing check: stale sweeps are skipped, not read (the server held up)

**What could happen.** If the server process is held up (a long garbage-collection pause, a
debugger, a laptop that slept), on waking every message of the gap is overdue at once. The pacer
would have read each of them from disk — up to the whole 83 MB recording, holding the session's
lock — only for the queue to throw all but the newest two away.

**Change.** Before reading a sweep or photo the pacer asks whether its successor on the same
channel is overdue too (`Timeline.nextOfSameChannel`); if so it is counted as dropped and never
read. Labels are never skipped. "Received + dropped = all" still holds.

**How it was checked.** A JUnit test moves the session's clock half a second forward mid-play:
the next sweep sent is the newest overdue one, at least 7 sweeps and 3 photos are counted as
dropped, the counts add up, all three label sets arrive. It was **not** reproduced on the real
server by actually freezing the process.

---

### Measured and NOT changed

- **A connection that reads nothing for about 20 seconds is closed by the server.** The sender
  blocks in the socket write; Tomcat's blocking-send timeout (20 s by default — the value was not
  read from Tomcat's documentation, only observed: closed somewhere before 25 s) ends it and the
  session is cleaned up (no thread left). Until then the queue holds at most 2 sweeps + 2 photos +
  1 clock + the labels. A stall of 6 s recovers by itself (`a.mts`). The browser side will
  reconnect (step D). Left as it is.
- **Ten connections at once** (42 MB/s in total, same machine): every one got all 399 sweeps in
  19.933 s, medians 50.5–51.2 ms, the worst 95th percentile 70.1 ms (one connection alone: 52–55 ms),
  nothing dropped. No change.
- **4× speed** (80 sweeps a second, 16.7 MB/s): 4.994 s for 4.975 s, median 12.5 ms, nothing
  dropped on this machine.
- **Memory.** Working set 158 MB at the start of the edge run, 206 MB before the eight extra plays,
  199 MB after them. Not a heap measurement; it says only that playing again does not add to it.
- **Threads.** One pacer and one sender per connection (22 for ten connections plus the script's
  own), zero after everyone leaves — also after 30 connections cut without a closing handshake.
  Read from a thread dump of the running server (`jcmd … Thread.dump_to_file`).
- **A text message / a 200 KB message** close that connection with 1003 / 1009 — the container's
  own behaviour, before our code. Unreadable bytes close it with 1007 (was 4500).
- **An epoch lower than the previous one is used as given.** The browser owns the numbers; the
  server only stamps. A browser that reuses a number cannot tell old from new — its bug to avoid.
- **The scene list** from an origin that is not allowed: HTTP 403 and no CORS header. `POST` 405.
- **A connection with no `Origin` header is accepted** (the Node checks rely on it). The origin
  list protects against other *web pages*, not against other programs on the machine. Accepted for
  a server meant to run locally; it must be revisited before any public deployment (design doc
  decision 7).

### Not tried

- Freezing the real server process (see above), a disk that disappears mid-play, a recording being
  rewritten while it is open.
- Anything across a real network: delay, loss, a proxy that buffers. Everything was on localhost.
- A browser as the client: see step B below.

---

## Step B — the receiving side (`src/lib/replay`, `components/replay/replay.worker.ts`) — 2026-12-08

### Context

- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`) in
  headless Chromium (Playwright), on the text-only check page `/stream-check` (no 3D view yet),
  against the real replay server and the recordings of `scene-0916` and `scene-1077`. The scripts
  start and stop the server themselves.
- Step check: `checks/b.js` (28 items). The edge script `checks/b_edge.js` (15 items) holds what
  that check never tried: a scene name the server does not have, 30 seeks in a row and 60
  play / pause presses, the server restarting while paused, a second scene to its end, a page that
  keeps each sweep for two seconds, two tabs at once, five reloads in the middle of playback, and
  the server's connection count after the pages are gone (read from a thread dump).
- `b_edge` was run before anything was changed: **15 of 15 passed.** No failing condition was found
  by running. The one real problem of this step was found by reading the code (Case 5).

### Case 5 — Every sweep allocated a fresh 208 KB copy (found by reading, fixed)

**Symptom.** None on screen and none in any check: playback was correct. But the worker allocated a
new 208 KB buffer for every sweep — about 4 MB of garbage a second — while the code and its comments
said the point path allocates nothing.

**Root cause.** The points travel as bytes inside the Protobuf message and are handed to the
transform as a slice of the decoded message. An `Int16Array` can only view memory that starts at an
even byte. The first version handled "odd start" as a rare case by copying into a new array. It is
not rare: measured on a real sweep message, the points start at **byte 83 — always odd** (the same
with and without the keyframe flag), so the "rare" branch ran for every sweep.

**Fix.** `transformSweep` takes a reusable `scratch` buffer; an odd-offset payload is copied into it
(one memcpy) instead of into new memory. `StreamReceiver` allocates that buffer once. Tests cover
the scratch path and a scratch buffer that is too small.

**Why it matters here.** "No allocation per sweep" is one of the claims this feature makes. A claim
like that has to be checked against where the bytes really are, not against the comment.

**What still allocates, and cannot be avoided:** the browser's WebSocket hands over each message as
its own `ArrayBuffer` (about 208 KB per sweep), and decoding creates a few small objects. Those
live and die inside the worker. The precise statement is: *our* point path allocates no buffer per
sweep, and the screen's thread receives no new large memory per sweep.

### Measured and NOT changed (step B)

- **A slow screen.** Holding each sweep 400 ms: 149–150 sweeps shown, 249–250 dropped in the
  worker, none by the server; ten seconds in, the newest sweep on screen was within 0.2 s of the
  server's clock (three runs: −13, 163, 132 ms). Holding each sweep 2 s: 31 shown, 368 dropped,
  playback reached the end. Shown + dropped = 399 in every run.
- **The worker's time per sweep** (decode + coordinates + colours): 0.45–0.58 ms.
- **The screen's thread:** no task longer than 50 ms during playback; JS heap 3.7–3.8 MB after each
  of five more plays. The worker's own memory was not measured.
- **Reconnecting:** the page noticed a killed server after 16 ms and resumed at 6.20 s when it had
  been at 5.95–6.00 s; paused before the restart, it came back paused at the same microsecond.
- **Five reloads mid-playback** left the server with two connections (the two tabs), not seven.

### Not tried (step B)

- A tab in the background, CPU throttling: meaningful only with the 3D view (step D).
- A sweep larger than the buffers, a photo that does not decode: unit tests only.
- No connect timeout of our own: a server that accepts the connection and never answers leaves the
  page at "connecting" until the browser gives up. Not reproduced, not changed.

---

## Step C — the Stream mode on screen (`components/replay/`, `page.tsx`) — 2026-12-08

### Context

- Run on the **production build** in headless Chromium (Playwright) with **software rendering — no
  GPU**, against the real replay server (the scripts start and stop it) and the recordings of
  `scene-0916` and `scene-1077`.
- Step check: `checks/c.js` (41 items). The edge script `checks/c_edge.js` (18 items) holds what it
  never tried: clicking a box in the 3D view itself, Esc and a click on empty ground, ten quick
  switches in and out of the mode, the Review / Explore shortcut keys, resizing the window while
  playing, a wild drag on the time bar while playing, the language button, Hide / Show photo,
  entering while the keyframe playback runs, an app scene the server has no recording of, practice
  mode, a 390 px window, two tabs.
- `c.js` first run: 39 of 41 — Case 6 and one wrong expectation of the script. `c_edge.js` first
  complete run: 17 of 18 after Case 7 stopped it earlier — Cases 7 and 8, plus two wrong
  expectations of the script. After the fixes: 41 of 41 and 18 of 18.

### Case 6 — While paused, the photo pane stayed empty (fixed)

**Symptom.** Right after a scene was opened (paused at its first moment) the photo pane was black
and its tag said only `CAM_FRONT`. The same after a jump while paused. During playback it was fine.

**Root cause.** The photo is painted when a sweep is drawn ("which photo is nearest to this
sweep?"). But a photo is decoded in the worker and arrives a moment AFTER its sweep was drawn. While
playing, the next sweep 50 ms later paints it. While paused there is no next sweep.

**Fix.** `StreamSource` also paints when a photo arrives, if a sweep of the same epoch is on screen.
(`paintPhoto` already skips the work when the nearest photo is the one that is painted.)

### Case 7 — No way to change the language in Stream mode (fixed)

**Symptom.** The language button was gone in Stream mode.

**Root cause.** The button is rendered by the page into the keyframe timeline's row. Stream replaces
that row with its time bar, and the button went with it. Nothing in the step check presses it.

**Fix.** `StreamTimeline` renders the same `LanguageButton`, next to the scene picker.

**The pattern** (again, after Edge_F#5): a new mode that replaces a shared pane must be checked for
what ELSE that pane carried.

### Case 8 — At 390 px the Stream screen stuck out 95 px sideways (fixed)

**Symptom.** In a 390 px window (far below the supported 1024 px) the page scrolled sideways by
95 px in Stream mode; the other modes do not.

**Root cause.** The row under the top bar and the time bar were single rows of `whitespace-nowrap`
parts with no narrow layout.

**Fix.** Below 1024 px the time bar's three parts stack; below 640 px the row under the top bar
shows only the chip and the scene name. At 1024 px and above nothing changed (41 of 41 again).

### Wrong expectations of the scripts (not app problems)

- `c.js`: "released at 60%" — the drag loop's floating-point step ended at 58%; the app was right
  (11.55 s for a release at 11.54 s).
- `c_edge.js`: "Next scene" from `scene-0916` is `scene-1077`, which the server HAS; the fallback is
  exercised with "Previous scene" (`scene-0796`) instead.
- `c_edge.js`: Playwright does not click an `aria-disabled` button without `force`; a person can
  still press it, and the app correctly does nothing and shows the reason.

### Measured and NOT changed (step C)

- **Software rendering:** 20 sweeps a second received and 20 drawn; 398–399 of 399 sweeps drawn
  over a whole play (drawn + dropped = 399 in every run); no task over 50 ms on the screen's
  thread. Not measured on a GPU by the scripts.
- **Ten quick mode switches** leave no connection on the server and the same `<canvas>` element.
- **Leaving the mode** closes its connection; the browser's review records and box edits are
  byte-for-byte unchanged by a Stream session (also after 14 shortcut keys pressed in Stream).
- **Two tabs** have independent playback and two connections; closing them leaves none.

### Not tried (step C)

- CPU throttling, a tab in the background, a real GPU: step D.
- The longest Review top bar (many reviewed + edits + NOT SAVED) with the fourth mode button, and
  the older scripts that read the top bar's text: the full regression of step E.
- A frame with more than 320 boxes (the layer's capacity; the largest keyframe in nuScenes-mini has 156).

---

## Step D — slow and absent, measured (no app code changed) — 2026-12-08

Numbers and method: `docs/plan-feature/assets/F14/2026-12-08_stepD/result.md` (`checks/d.js`).
Nothing in the app failed. Two things are worth keeping from the measuring itself:

- **`Page.setWebLifecycleState({ state: 'frozen' })` did not freeze the headless page at all.** The
  first version of the "tab in the background" check used it: the page kept drawing (150 sweeps
  across the "freeze"), so the check measured nothing and three of its items failed
  (`d_first_run.txt`). The condition is now produced directly — `requestAnimationFrame` is held back
  for six seconds, which is what a hidden tab does to drawing: 2 sweeps drawn, 117 of 120 given
  back and counted, memory flat, in step again 0.19 s behind after 1.5 s. A hidden tab's timer
  throttling is not part of that.
- **Waiting for "ended" right after pressing Play at the end reads the previous play's "ended".**
  The repeated-play check lost its place that way; it now waits for the new play to start first.
  (The app shows "ended" until the new epoch arrives — a few milliseconds; nothing to fix.)

Measured: with the screen's thread slowed six times, the keyframe view's way of handling a sweep
falls 2.7 s behind in ten seconds (19 fps, 23 long tasks); the Stream mode stays 0.07 s behind
(58 fps, none). At full speed both keep up, and the difference is headroom: 118 → 41 ms of script
per second, 47.7 → 7.5 MB of new JS memory per second, 43 → 3 large collections in ten seconds.

---

## Step E — the full regression, and what it found — 2026-12-08

### Context

Step E ran every screen check of the earlier features once against the production build
(`docs/plan-feature/assets/F14/checks/regress.js`: 51 scripts, one at a time, 13:03–14:36;
`2026-12-08_stepE/regression_summary_1st.txt`): **2,308 passed, 26 failed, 2 did not start.** A
run before it was stopped after its first script, which had already found Case 9. Sorting the 26
and the 2:

| What | Where | Verdict |
|---|---|---|
| The widest Review top bars wrap | fix-usage-2 `a.js` A-28 / A-29 (first run), F8 `e.js` ×2 | **Caused by F14** — Case 9 |
| "The bar names the dataset" at 1024–1279 px | hide-coco ×12 | The fix for Case 9 hides the name there; the script's expectations follow the new rule |
| The Stream screen received almost nothing | F14 `c.js` ×9, then the guide's Stream section | **Not the app** — Case 12; but looking for it found Cases 10 and 11, which are |
| Three mode buttons expected in practice | fix-usage `a.js` 19-09 | Stale script (`Stream:off` is the fourth) |
| The room left in the bar, pinned to the pixel | F8 `f2.js` | Stale numbers (the Stream button is 58 px) |
| The top bar's text is the same in both languages | F12 `a.js` A-2 | Stale since the F13 follow-up (#30: the guide link is "가이드" / "Guide"); the F13 regression ran before that change |
| A script error after the last item; two scripts not started | fix-usage `c.js`, `d.js`; F10 `b.js`, `c.js` | The runner passed the wrong arguments (fixed in `regress.js`: `EXTRA`) |

### Case 9 — The fourth mode button made the widest top bars wrap (fixed, in three rounds)

- **Symptom.** Three bars, each found by a different script of the regression: with every box
  reviewed and the "Not saved" warning ("2424 / N", "888 rejected", "888 unsure", "88 edited",
  "Not saved") the Review bar wrapped at 1024 and 1040 px; on the practice set it wrapped at
  1280 px; Evaluate with 3D results on screen wrapped at 1024 px. The bar's slot has a fixed
  height, so a wrapped line paints over the filter bar.
- **Cause.** The `Stream` button is 58 px, and those bars had less than that to spare.
- **Fix.** `Header.tsx`: the dataset's name "nuScenes" (51 px + a 12 px gap) is hidden on the fixed
  layout below 1280 px, and in Review (the mode with the Practice toggle) below 1400 px — the same
  pattern as the app title, with other widths. The badge next to it still names nuScenes in its
  tooltip. At the user's window (1536 px) every mode shows the name.
- **The three rounds.** (1) Hidden below 1280 px in every mode: the practice bar still wrapped at
  1280 px. (2) Hidden only in Review, up to 1399 px, to keep what the hide-coco session had
  promised ("the bar names the dataset") in the other modes: Evaluate with 3D results then
  wrapped at 1024 px. (3) Both. Each round was found by running the old scripts again, not by
  thinking about it — "the other modes have the room" was a guess.
- **Open for the user:** whether something else should give way instead of the name.

### Case 10 — The server compressed every WebSocket message (fixed)

- **Symptom.** None while the machine was fast. When it slowed down, the browser received 0 to 5
  sweeps a second instead of 20 and "Dropped by server" climbed.
- **Cause.** Every browser offers `permessage-deflate` and the servlet container accepts it by
  default (`new WebSocket(...).extensions` read `permessage-deflate;client_max_window_bits=15`).
  So the server deflated every message. A profile of the server showed the sender in
  `java.util.zip.Deflater` and `PerMessageDeflate.sendMessagePart`, writing 8 KB at a time — about
  17 socket writes of 1–2 ms for one sweep instead of one write. Measured on the recording: a
  sweep (203 KB) deflates to 67 %, a photo (JPEG) to 100 %.
- **Fix.** `socket/NoCompressionFilter`: a servlet filter hides the `Sec-WebSocket-Extensions`
  request header, so nothing is negotiated (`extensions` is now `""`). JUnit:
  `aClientThatOffersCompressionIsNotGivenIt` (it failed before the filter).
- **Why it was not seen before.** The Node client of step A (`a.mts`) does not offer compression,
  and in the browser the cost fitted inside the 50 ms between two sweeps on an idle machine.
- **What this costs.** Over a real network the stream is 4.2 MB/s instead of about 3 MB/s. If the
  server is ever deployed, compression is a decision to take then, with a measurement.

### Case 11 — One interrupted read closed the recording for every connection (fixed)

- **Symptom.** After a connection closed at the wrong moment, the server logged
  `Cannot read lidar … ClosedByInterruptException`, and from then on every connection got "The
  recording could not be read" for that scene until the server was restarted (seen once, 15:23).
- **Cause.** `ReplaySession.close()` interrupted the pacing thread. Java closes a `FileChannel`
  when the thread reading it is interrupted — and the channel is shared by all connections.
- **Fix.** Two layers. `ReplaySession.close()` wakes the pacer through its condition instead of
  interrupting it. `Recording` reopens a channel that was closed under it: the interrupted reader
  still fails, a reader that only stood next to it reads again, and a recording closed on purpose
  stays closed. JUnit: `aReaderThatIsInterruptedDoesNotBreakTheRecordingForTheOthers` (failed
  before), `aRecordingThatWasClosedStaysClosed`.
- **Not caught by the step A edge checks** because it needs a close to land inside a read of a
  fraction of a millisecond.

### Case 12 — On a busy machine the checks' software renderer starves the page (not an app problem)

- **Symptom.** `c.js` passed 41 / 41 alone and failed 9 items inside the regression; later the
  guide's Stream section failed the same way, also alone: almost nothing received, most sweeps
  dropped by the server, long tasks on the screen's thread.
- **What was ruled out, by measuring.** The server (restarted: same), the recording file (random
  reads 0.04 ms), the loopback connection (203 KB in 0.8 ms), the processor's plain speed, the
  browser's basics (frame interval 16.7 ms, a 5 ms timer in 5.8 ms, worker round trip, local fetch).
- **What it was.** The same playback **drawn with the graphics card** (`--use-angle=d3d11`,
  headless, Intel UHD) received 20 and drew 20 a second, dropped nothing, and had no long task —
  at the very time the software renderer (SwiftShader) managed 0 to 12. The software renderer
  needs many idle processor cores; other programs were in use on the machine at those times. Why
  exactly the machine could not give them was not established (no turbo, most cores parked, and
  the system timer at its coarsest were all observed; none was proven to be the cause).
- **What was done.** `CHECK_GL=gpu` (F14 `c.js`, `c_edge.js`) and `GUIDE_GL=gpu` (the guide's
  capture and the demo recording) draw with the graphics card. The default stays software
  rendering, which is the same on every machine. The guide's pictures of 2026-12-08 and the demo
  video were taken with the graphics card.
- **Two things learned about the machine, kept because they will come up again.** (1) Windows
  gives a process in the background the coarsest system timer (15.6 ms) at times, and ignores its
  request for a finer one (`timeBeginPeriod(1)` returned success and changed nothing). A timed
  wait in the server then ends up to one tick late. That is not cumulative (sending is scheduled
  against the clock), but at 4× two sweeps are 12.5 ms apart — less than a tick — so the pacer
  wakes to find two due and skips the older one, as designed. Three JUnit tests that counted
  sweeps at 4× failed in that state and now play at the recorded speed. (2) The step A check's
  limits ("no sweep more than 30 ms late", "at 2× none is left out") hold only with a fine timer:
  in the coarse state the Node client measured a median of 39 ms and lost 22–33 of 399 sweeps
  at 2×.

### Not tried (step E)

- A second full regression on the final build: the scripts that failed or that read the top bar
  were run again instead (see `2026-12-08_stepE/`).
- The server behind a real network (compression, latency, loss).

## Follow-up — the moment bridge (Review ↔ Stream) — 2026-12-08

### Context

- Design: `docs/plan-feature/F14_followup_moment_bridge.md`. Affected code: `lib/replay/moment.ts`
  (new), `lib/replay/inbox.ts`, `connection.ts`, `receiver.ts`, `components/replay/useStream.ts`,
  `components/viewer-3d/Viewer3D.tsx`, `app/page.tsx`. The server was not changed.
- Check: `docs/plan-feature/assets/F14/checks/bridge.js` (45 checks; captures and its output in
  `assets/F14/2026-12-08_bridge/`).

### Case 13 — An Open followed at once by a Seek left the screen empty (fixed)

- **Symptom.** With the design's "send `seek` right after `open`", entering Stream from frame 9
  connected (`● Server · localhost:9090`) and the server logged `Opened scene-0916 (epoch 3)` —
  but nothing was drawn: 0 sweeps, time bar `00.000 / 0.000 s`, no scene name. No error anywhere.
- **Cause.** The server stamps the scene's description (`SceneInfo`) with the epoch of the Open.
  The browser had already started the Seek's epoch (both commands leave before any answer comes),
  and `Inbox` ignores every message of an epoch that is not current. So the description was
  dropped as stale, the worker never got the LiDAR calibration (`makeSensorToRender`), and
  `pumpSweep` waits for exactly that. The reconnect path sends the same Open + Seek pair and had
  always worked — because there the description from the first connection was still held.
- **The design doc had this wrong.** Its chapter 5 says an `open` followed by a `seek` "is enough"
  and names the order of the two as the only risk (chapter 11). The order was right; what the
  design did not look at is what the ANSWER to the first command is stamped with.
- **Fix (browser only).** The scene's description stays valid across a jump inside that scene:
  `Inbox.setEpoch(epoch, sameScene)` remembers the epoch of the latest Open and takes a `scene`
  message of that epoch or later even when a newer epoch is current. `ReplayConnection` tells its
  owner which kind each epoch is (`onEpoch(epoch, sameScene)`: a Seek keeps the scene, an Open
  does not). A description of a scene that has been left for another is still ignored. Sweeps,
  photos, boxes and clocks of the older epoch are ignored as before, so the scene's first moment
  is never drawn on the way to the moment asked for (one sweep drawn, measured in `bridge.js`).
- **Tests.** `inbox.test.ts` (three: taken after one jump, after several, not after another
  Open), `receiver.test.ts` ("opened and jumped at once…"), `connection.test.ts` (Open and Seek
  given before the socket opens arrive in that order, also after a failed first attempt; an Open
  of another scene forgets the position).
- **Why not the other way** (send the Seek only after the description has arrived): the scene's
  first moment would be drawn first and then replaced — the wrong moment on screen for an instant,
  and a second sweep through the buffers. With the fix the first thing drawn is the moment asked for.

### Wrong expectations of the scripts (not app problems)

- `bridge.js`, first runs: "a box selected" looked for the word `Object` in Review's details pane
  (that word is Stream's; Review's says `SELECTED`). And "Review is where it was left" compared the
  details pane with its text at the very start of the script — by then the photo pane's camera
  had changed (`2D box` row: `1063, 469 · 499×168` → `0, 492 · 209×178`), which is the camera
  choice of the steps in between and nothing the bridge touches. It now compares with the text
  read just before leaving.

### Measured and NOT changed

- **The name tag and the button at 1024 px.** The 3D view is 392 px wide there; both corner
  buttons are picture-only (25 px + 25 px). The tag ends 190 px before the button in Review,
  Evaluate and Explore and 135 px before it in Stream. The longest tag (practice, 338 px) never
  meets the button: Stream is off in practice, so the button is not offered.
- **The way back from Evaluate or Explore goes to Review.** As designed (a box is judged in
  Review). Shown to the user after building: it stays (2026-12-08, "둘 다 그대로 두고 커밋하자"), and
  so does returning to the frame of the last moment seen when the trip was made by the top bar.

### Not tried

- A reconnect in the short time between entering Stream and the first sweep (the unit tests cover
  a failed FIRST attempt; a drop after the Open was sent but before its answer is the reconnect
  path, which re-sends Open + Seek).
- Two tabs entering at different moments (each tab has its own connection; F14's two-tab check
  still passes).
- The full regression: the scripts this change can reach were run instead (see the checklist).
