# Edge Case Log — F14: Streaming replay

> Cases found while building F14. See the design doc `docs/plan-feature/F14_streaming_replay.md`
> and `docs/plan-feature/assets/F14/` (`checks/`, the per-step `result.md` files). The checklist
> entry and the architecture section are written when the feature is finished.
>
> This file grows per step: **Step A (the replay server)**, **Step B (the receiving side)**,
> **Step C (the Stream mode on screen)** and **Step D (slow and absent, measured)**, all 2026-12-08.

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

