# AGENTS.md

> **Mirror of `CLAUDE.md`** for agents that read `AGENTS.md` (e.g. Codex). `CLAUDE.md` is canonical:
> when it changes, copy it here and change only the references to the file itself (`CLAUDE.md` →
> `AGENTS.md`). Document paths stay `.claude/docs/` because that is where the files are.
<!-- KO (move to a localized file)
> **`CLAUDE.md`의 사본**으로, `AGENTS.md`를 읽는 에이전트(예: Codex)를 위한 것이다. 원본은 `CLAUDE.md`다. 원본이 바뀌면
> 여기로 복사하고, 이 파일 자신을 가리키는 곳(`CLAUDE.md` → `AGENTS.md`)만 바꾼다. 문서 경로는 실제 위치인
> `.claude/docs/`를 그대로 쓴다.
-->

## 필수조건

해당 파일을 읽었다는 것을 검증하기 위해 답변하기 전에 "지침에 의거하여 답변할게" 라고 말해줘.

## Project

AI Object Detection Viewer — a portfolio project to demonstrate 3D visualization,
AI detection data parsing, and 2D/3D multi-view synchronization.
Not a production AI system.

**COCO mode is hidden from the UI (since 2026-11-29).** The screen offers nuScenes only (the
header lists one dataset, so there is no switcher). The COCO parser, the 2D→3D estimator, their
tests and the sample data are kept, so every rule below that mentions COCO still applies to that code.

## User Context

- Experienced: React, Next.js, TypeScript, state management, API integration, frontend performance
- New to: Three.js, WebGL, React Three Fiber, 3D visualization, AI data domain (Object Detection,
  Bounding Box, Point Cloud, Annotation), Zustand
- When explaining any topic listed under "New to", including 3D-related technologies, AI data domain concepts, and Zustand, provide beginner-friendly explanations.
- For AI domain and 3D implementation: this is an unfamiliar area, but apply 
  the same engineering standards as the rest of the project — proper error 
  handling, appropriate abstraction, and performance awareness. Avoid 
  over-engineering (e.g. adding unnecessary layers or speculative generalization), 
  but do not simplify below production quality either.

## Tech Stack (core)

Next.js, TypeScript, Tailwind CSS, Zustand, Three.js, React Three Fiber, @react-three/drei,
SVG overlay for 2D bounding boxes, Vercel for deployment.

Replay server (F14 only, since 2026-12-08): Java, Spring Boot, WebSocket, Protobuf — a thin server
that replays a recorded nuScenes drive at its original pace. It keeps no data: no database, no auth,
no multi-user state.

Do NOT add TanStack Query, Recharts (until post-MVP), database, or auth. The only backend is the
F14 replay server; do not add other server features without explicit user approval.

## Reference Documents

**AGENTS.md (this file) is the single entry point.** New contexts read this first;
it routes to every other document below. Always loaded with each session.

The project's full design is reconstructed from four doc groups:

| Group | Files | Role |
|---|---|---|
| **Spec triangle** (the design itself) | `docs/PROJECT_DESIGN.md` + `.claude/docs/architecture.md` + progress log (`mvp-checklist.md` 🔒 frozen → `post-mvp-checklist.md` active) | why + current structure + progress |
| **Rules + entry point** (always loaded) | `AGENTS.md` | Immutable Rules, Workflow Rules, Error Defaults, Testing Policy |
| **Reading aids** (consulted as needed) | `.claude/docs/domain-glossary.md` + `docs/edgecases/Edge_#N.md` | terminology + per-Step decision history |
| **Feature design + handoff** (post-MVP F3 onward) | `docs/plan-feature/HANDOFF.md` + `docs/plan-feature/F#_*.md` (index: `docs/plan-feature/README.md`) | cross-session handoff + the pre-implementation design of each feature |

Detail per file:

- `.claude/docs/architecture.md` — current spec: data model, folder structure, data flow,
  component contracts, validation rules. Updated each Step.
- `.claude/docs/mvp-checklist.md` — 🔒 **FROZEN** MVP completion record (Steps 1–11). Read-only,
  treated like `PROJECT_DESIGN.md`: a baseline for comparison, not a working doc. Never append new
  work here.
- `.claude/docs/post-mvp-checklist.md` — **active** progress log for post-MVP feature work. Same
  per-feature template as the MVP checklist (Goal / Scope / Done when / Tests / Decisions / Edge
  refs), but the unit is a loose "Feature", not a strict "Step". Updated as features land.
- `.claude/docs/domain-glossary.md` — 3D/AI term definitions. Read before explaining domain
  concepts to the user. Add new terms here the moment a feature introduces them.
- `docs/edgecases/Edge_#N.md` — per-Step edge case discoveries, root causes, resolutions, and
  deferred items. Cross-referenced from `mvp-checklist.md`'s Step entries; read the relevant
  Edge_#N.md when starting any Step that has deferred cases pointed at it. Post-MVP features use
  `Edge_F#N.md` (created only when a feature actually surfaces edge cases), cross-referenced from
  `post-mvp-checklist.md`.
- `docs/plan-feature/` — **pre-implementation design docs for post-MVP features (F3 onward), plus
  the cross-session handoff.** Each large feature (F#) is done in its own session, so this folder is
  what carries intent across sessions. Written in Korean (the user reads and approves these).
  - `HANDOFF.md` — **read first in any session that works on F3+.** Current state and next action,
    how to work with the user, why the roadmap direction was chosen (so settled decisions are not
    re-litigated), per-feature design guidance for F3–F8, how to write a design doc, and the
    session start/end checklists. Update its "현재 상태" and "세션 기록" sections at the end of
    every session.
  - `F#_*.md` — one design doc per feature (problem, target, scope, steps, decisions with
    alternatives, done-when, rule interactions, risks). Written at the start of that feature's
    session and approved by the user before implementation. It is the *proposal*; once the feature
    lands, the outcome is recorded in `post-mvp-checklist.md` and `architecture.md`, and the design
    doc is kept as the record of what was planned (do not rewrite it to match the result).
  - `README.md` — index of the design docs and their status.
- `docs/PROJECT_DESIGN.md` — **READ-ONLY historical record** of the original project vision and
  decisions. Read ONLY when (a) clarifying user intent, (b) resolving conflicts between docs, or
  (c) deciding whether a feature fits the project goal. Do NOT read for routine implementation tasks.
  **Never edit this file.** If new information would change a decision, record it in
  `architecture.md` or `post-mvp-checklist.md` — never alter the original record. Preserving the
  original vision is what lets it serve as a comparison baseline for future decisions.
- `ANALYSIS_GUIDE.md` (repo root) — **entry point for readers who analyse the repository from GitHub**
  (claude.ai or the Claude app connected to the repo, reviewers). Written in Korean only. Reading order,
  how far to trust each doc, what is not in the repo (git-ignored or outside it), and one index of every
  doc link. It is not a working doc for these sessions. Keep no drifting numbers in it.
  <!-- KO (move to a localized file)
  `ANALYSIS_GUIDE.md`(저장소 루트) — **GitHub에서 저장소를 분석하는 사람과 AI**(저장소를 연결한 claude.ai나 Claude 앱,
  리뷰어)를 위한 입구. 한글로만 쓴다. 읽는 순서, 문서마다 얼마나 믿을지, 저장소에 없는 것(.gitignore 또는 저장소 밖),
  모든 문서 링크의 색인. 이 세션들이 일할 때 쓰는 문서는 아니다. 바뀌는 숫자는 넣지 않는다.
  -->

Routing shortcuts:
- Unsure about a 3D/AI term → read `domain-glossary.md` before answering.
- Structural or multi-file changes → read `architecture.md` first.
- Working on a post-MVP feature → read `post-mvp-checklist.md` (and any Edge_F#N.md it links).
- Starting or continuing F3 or later → read `docs/plan-feature/HANDOFF.md` first, then that
  feature's design doc in `docs/plan-feature/` (write it first if it does not exist yet).
- User references "step N" → read `mvp-checklist.md` (🔒 frozen; and any Edge_#N.md it links).
- A feature lands, or a doc is added, removed or renamed → update `ANALYSIS_GUIDE.md` §7 (not in the
  repo) and §9 (link index), and check that its links still point to tracked files.
  <!-- KO: 기능이 끝나거나 문서가 생기거나 없어지거나 이름이 바뀌면 → `ANALYSIS_GUIDE.md`의 7장(저장소에 없는 것)과
  9장(링크 모음)을 고치고, 링크가 모두 git이 추적하는 파일을 가리키는지 확인한다. -->
- You edit `CLAUDE.md` → make the same change in `AGENTS.md` in the same commit. `AGENTS.md` is its
  mirror for agents that read that file (e.g. Codex): change only the references to the file itself,
  and keep the `.claude/docs/` paths.
  <!-- KO: `CLAUDE.md`를 고치면 → 같은 커밋에서 `AGENTS.md`도 똑같이 고친다. `AGENTS.md`는 그 파일을 읽는 에이전트(예: Codex)를
  위한 사본이다. 파일 자신을 가리키는 곳만 바꾸고, `.claude/docs/` 경로는 그대로 둔다. -->

## Immutable Rules

These rules must never be broken. If a request conflicts with them, propose an alternative.

1. `Detection2D.id` and `Detection3D.id` MUST be identical for the same object.
2. `selectedObjectId` is the single source of truth for object selection.
   Do NOT create `selected2DObjectId` or `selected3DObjectId`.
3. COCO parsing and coordinate conversion logic MUST live outside React components
   AND outside the Zustand store.
4. Do NOT expand MVP scope without explicit user approval.
5. The 3D viewer is the main view; the 2D viewer is a supporting context view.
6. 3D coordinates are ESTIMATED from 2D bbox data. They are visualization approximations,
   not real-world depth. Never claim otherwise in code comments or UI.
7. COCO is a 2D-only dataset format. Do NOT attempt to read 3D fields from COCO JSON.

## Workflow Rules

- Before any multi-file or architectural change, propose a short plan and wait for approval.
- After implementation, summarize: changed files, key logic, and any rule conflicts encountered.
- If a package script is needed, inspect `package.json` instead of guessing commands.
- Avoid editing unrelated files. Stay within the scope of the current step.
- If installing a new library, verify the latest stable version is compatible
  with the existing Three.js / R3F versions before installing.

## Error & Edge Case Defaults

- Invalid or empty COCO JSON → render a clear empty/error state, never crash.
- Missing detection fields → skip that detection with a console.warn, do not throw.
- Frame with zero detections → render the image/point cloud with no overlays.
- Confidence threshold filtering happens at the selector level, not at parse time.


## Testing Policy

- Unit tests only until Step 5. Integration tests begin at Step 5 (2D↔3D sync).
- Test only: `lib/coco/` parsing, `lib/geometry/` conversion, `store/` selectors/actions.
  (F14) `lib/replay/` stream handling is tested the same way.
  Do NOT test UI rendering or React component structure.
- Test files live next to the module they test: `parser.ts` → `parser.test.ts`.
- Tool: **Vitest**. Introduce at end of Step 1. No `@testing-library/react` in MVP.
- Replay server (F14): JUnit for the pacing, seeking and recording-reader logic, plus one WebSocket
  round-trip test.
- Step-by-step test scope: see `mvp-checklist.md` Tests sub-items.
- Writing rules and layer boundaries: see `architecture.md` Testing Boundaries section.

## Commit Convention

Use conventional commits: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`.
Keep commits scoped to one MVP step when possible.