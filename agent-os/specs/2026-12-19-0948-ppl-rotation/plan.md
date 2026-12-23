# Push/Pull/Legs rotation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Add Workout" shows the next Push/Pull/Legs A/B day first, after the newest *ticked* one,
and loading a starter fills its weights from the last ticked workout with the same title.

**Architecture:** Two pure functions in a new `features/body/rotation.ts` read the workout history
the modal already has from `useWorkouts` (no new query, no server change). `WorkoutModal.tsx`
renders the six PPL starters in that order ("Up next", "Then") above the other starters, and
`loadStarterTemplate` passes the starter's exercises through the weight fill before loading them.

**Tech Stack:** React 19, TypeScript, Tailwind, React Hook Form, Vitest + React Testing Library.

**Spec:** `agent-os/specs/2026-12-19-0948-ppl-rotation/shape.md` (approved 2026-12-19, with a
clickable prototype shown in the conversation).

## Global Constraints

- Cycle order is `PPL_TEMPLATES` order: `Push A → Pull A → Legs A → Push B → Pull B → Legs B → Push A`.
- "Done" means `workout.completed === true`. An unticked workout never moves the cycle.
- Titles match trimmed and case-insensitive. No ticked PPL workout in history → Push A first.
- Weights come from the last ticked workout **with the same title**, matched by exercise name
  (trimmed, case-insensitive), set *n* from set *n*; extra sets repeat the last weight. Sets and
  reps stay as the starter defines them.
- Saved routines (localStorage "Saved Workouts", `loadTemplate`) load exactly as today: no fill.
- Web/PWA only. No backend, API, `packages/shared` or `mobile/` change.
- Copy, exactly: section labels `Up next`, `Then`, `Other routines`; card line
  `Last ticked {date}` or `Not done yet`; editor note
  `Weights from your last ticked {title}, {date}` or `First time on this day, so no weights yet`.
  `{date}` is `formatDate(date, settings.dateFormat)`, as the modal already formats dates.
- Before any test or typecheck run: check CPU and RAM, and name heavy processes that aren't ours
  instead of killing them (Yoni's standing rule). The frontend suite flakes under load.

**Standards, quoted. Read each file before writing; reviewers check against these, not the plan.**

`agent-os/standards/frontend/components.md`, for `rotation.ts` and `WorkoutModal.tsx`:
> - **Reach for `components/ui/` first — on both clients.** A new styled `<div>` that duplicates `card.tsx` or `button.tsx` is a bug
> - **Feature logic lives in `features/<domain>/`** (api, mappers, derived state like `useGoalProgress`), not inside components.
> - Import via the `@/` alias, never long relative chains.
> - No unnecessary re-renders — memoize callbacks passed to list children.

`agent-os/standards/frontend/mobile-ui.md`, for the picker:
> - Card-based: every food, workout, and exercise item is a card — `rounded-2xl`, `shadow-card`, generous padding.
> - Touch targets ≥ 44px. Icon-only buttons still need a 44px hit area.

`agent-os/standards/frontend/design-tokens.md`, for any class in the picker:
> Use Tailwind classes bound to CSS variables in `index.css`. Never hardcode a hex or arbitrary HSL.
> Cards use `rounded-2xl` or larger. Never write a bracket value — `rounded-[22px]` is `rounded-2xl`

`agent-os/standards/frontend/data-fetching.md`, for history access:
> All server state goes through TanStack Query. No `useEffect` + `fetch`.

The modal already calls `useWorkouts()` (`WorkoutModal.tsx:721`). Use that `workouts` array.
Don't add a second hook call or query key.

`agent-os/standards/global/testing.md`, for every test:
> - **Unit tests co-locate** with the file under test: `auth.ts` → `auth.test.ts`. Not in a `__tests__/` folder.
> **Run the frontend suite from `frontend/`.**
> - `npm run lint` is `tsc --noEmit` — a type error is a lint failure. Run it in whichever package you touched

`agent-os/standards/global/domain-conventions.md`:
> - **Weight** — kilograms, in workouts and in voice parsing.

Copy the weight numbers as they are, with no unit conversion, as the logger's `addExercise`
already does (`WorkoutModal.tsx:474-480`).

## Review Focus

- **A renamed workout** ("Push A - short version", ticked) is ignored. The cycle falls back to the
  newest ticked workout with an exact six-day title. Test in Task 1.
- **A bodyweight exercise** (Push-up, Pull-up) whose last weights are all `undefined` stays
  without a weight. It is not filled with `0` or `NaN`. Test in Task 1.
- **The same exercise twice in last time's workout** takes its weights from the first
  occurrence. Test in Task 1.
- **History order isn't date order.** The cache appends a new workout at the end
  (`useWorkouts.ts` `addMutation`), so "newest" is by `date`, never by array position. Test in
  Task 1.
- **History is still empty while loading.** The picker shows Push A first and re-orders when
  `workouts` arrives, because the order is derived with `useMemo` on `workouts` and is never
  stored in state. Covered by the empty-history test in Task 1 and the modal tests in Task 2.

---

### Task 1: Rotation and weight-fill functions

**Files:**
- Modify: `frontend/src/lib/workoutTemplates.ts:41`: export `PPL_TEMPLATES` (add `export`; nothing else).
- Create: `frontend/src/features/body/rotation.ts`
- Test: `frontend/src/features/body/rotation.test.ts`

**Interfaces:**
- Consumes: `PPL_TEMPLATES`, `StarterTemplate` from `@/lib/workoutTemplates`; `Exercise`, `Workout`
  from `@/types/workout`.
- Produces:
  - `lastTickedByTitle(workouts: Workout[], title: string): Workout | undefined`: the newest
    (by `date`) workout with `completed === true` whose title matches.
  - `rotationOrder(workouts: Workout[]): StarterTemplate[]`: all six `PPL_TEMPLATES`, starting
    with the one after the newest ticked PPL workout.
  - `fillWeightsFromLast(exercises: Exercise[], last: Workout | undefined): Exercise[]`: returns
    new exercises. Each exercise with no weight of its own and a same-name match in `last` gets
    `weightPerSet` (length `sets`) and `weight` (its first defined value). Every other exercise
    is returned unchanged.

- [ ] **Step 1: Write the failing tests** in `rotation.test.ts`, with a helper
  `w(title, ymd, completed, exercises = [])` building a `Workout` with `date: new Date(ymd + 'T12:00:00')`.
  Titles of `rotationOrder(...)` results:
  - `rotationOrder([])` → `['Push A','Pull A','Legs A','Push B','Pull B','Legs B']`
  - ticked Legs B (12-17) → starts `Push A`
  - ticked Pull A (12-11) → starts `Legs A`
  - ticked Pull A (12-11) + unticked Legs A (12-12) → starts `Legs A`
  - array `[ticked Pull A 12-11, ticked Push B 12-10]` → starts `Legs A` (date order, not array order)
  - ticked `'  push a '` → starts `Pull A`
  - ticked Pull A (12-11) + ticked `Upper Body` (12-12) → starts `Legs A`
  - ticked Pull A (12-11) + ticked `Push A - short version` (12-12) → starts `Legs A`

  `lastTickedByTitle`:
  - `[ticked Push A 12-10, unticked Push A 12-18, ticked Pull A 12-11]`, `'Push A'` → the 12-10 one

  `fillWeightsFromLast`:
  - Bench 3 sets, last Bench `weightPerSet [80, 82.5, 85]` → `weightPerSet [80, 82.5, 85]`, `weight 80`
  - Bench 3 sets, last Bench 2 sets `[80, 85]` → `[80, 85, 85]`
  - Bench 3 sets, last Bench `sets 3, weight 60`, no `weightPerSet` → `[60, 60, 60]`
  - last has `'bench press'` (case differs) → filled
  - exercise not in last → returned unchanged (`weightPerSet` undefined)
  - `last` undefined → result deep-equals input
  - exercise already `weight: 50` → unchanged
  - last Push-up `weightPerSet [undefined, undefined]` → unchanged, no `0`
  - last has Bench twice (`[80,80,80]` then `[100,100,100]`) → `[80, 80, 80]`
  - input array and its objects are not mutated

- [ ] **Step 2: Run them to make sure they fail**

  Run (from `frontend/`): `npx vitest run src/features/body/rotation.test.ts`
  Expected: FAIL, cannot resolve `./rotation`.

- [ ] **Step 3: Export `PPL_TEMPLATES` and implement the three functions** in `rotation.ts`.
  Normalise titles and names with `s.trim().toLowerCase()`. "Newest" compares `date.getTime()`;
  on a tie, either is acceptable (spec). A previous exercise's per-set weights are its
  `weightPerSet` when `length === sets`, otherwise `sets` copies of `weight`, which is the same
  rule as `getSetRows` (`WorkoutModal.tsx:69`). "No weight of its own" means `weight === undefined`
  and no defined entry in `weightPerSet`.

- [ ] **Step 4: Run the tests to make sure they pass**

  Run: `npx vitest run src/features/body/rotation.test.ts`
  Expected: PASS, every case above.

- [ ] **Step 5: Typecheck and commit**

  Run (from `frontend/`): `npx tsc --noEmit`. Expected: no output.

  ```bash
  git add frontend/src/lib/workoutTemplates.ts frontend/src/features/body/rotation.ts frontend/src/features/body/rotation.test.ts
  git commit -m "feat(workouts): order the PPL split by the last ticked day"
  ```

---

### Task 2: The picker and the weight fill in `WorkoutModal`

**Files:**
- Modify: `frontend/src/components/body/WorkoutModal.tsx`: the starter grid
  (`:1074-1094`), `loadStarterTemplate` (`:950-957`), the open/reset effect (`:875-913`).
- Test: `frontend/src/components/body/WorkoutModal.test.tsx`

**Interfaces:**
- Consumes: `rotationOrder`, `lastTickedByTitle`, `fillWeightsFromLast` (Task 1);
  `PPL_TEMPLATES`, `STARTER_TEMPLATES`; `workouts` from the existing `useWorkouts()` call;
  `formatDate` and `settings.dateFormat` already in the modal.
- Produces: nothing outside this file.

- [ ] **Step 1: Make the `useWorkouts` mock read a hoisted list** (additive). Add
  `workoutsState: { list: [] as Workout[] }` to the existing `vi.hoisted` block, return
  `workouts: workoutsState.list` from the mock, and reset `workoutsState.list = []` in
  `beforeEach`. Every existing test still sees `[]`.

- [ ] **Step 2: Write the failing tests** in a new `describe('PPL rotation picker')`. Use the same
  `w(...)` helper shape as Task 1:
  - ticked Legs B (12-17) → `within(getByRole('region', { name: 'Up next' }))` has `Push A`, and
    the buttons in `getByRole('region', { name: 'Then' })` read, in order,
    `Pull A, Legs A, Push B, Pull B, Legs B`
  - ticked Pull A (12-11) + unticked Legs A (12-12) → Up next is `Legs A`
  - `getByRole('region', { name: 'Other routines' })` contains `Upper Body` and no `Push A`
  - ticked Push A (12-10) with Bench Press `weightPerSet [80, 80, 80]`, ticked Upper Body (12-12)
    with Bench Press `[100, 100, 100]`: click Push A → first `Set 1 weight in kg` input has
    value `80`; text `Weights from your last ticked Push A, …` is shown
  - empty history, click Push A → `First time on this day, so no weights yet`; first
    `Set 1 weight in kg` value is `0` (the input's display of `undefined`)
  - the Push A card shows `Last ticked …` when it has one and `Not done yet` when it doesn't
  - a saved template from `storage.get` (`mockReturnValueOnce`) with Bench Press `weight: 50`
    and history holding a ticked workout of the same title with Bench `[90, 90, 90]`: click it in
    Saved Workouts → first `Set 1 weight in kg` is `50`

- [ ] **Step 3: Run them to make sure they fail**

  Run (from `frontend/`): `npx vitest run src/components/body/WorkoutModal.test.tsx`
  Expected: the new tests FAIL (no `Up next` region); all existing tests still PASS.

- [ ] **Step 4: Implement**
  - `const rotation = useMemo(() => rotationOrder(workouts), [workouts])`. Compute the other
    starters once as `STARTER_TEMPLATES.filter((t) => !PPL_TEMPLATES.includes(t))`.
  - Pull the existing starter card button (`:1079-1090`) into a local `StarterCard` in this file,
    with props `{ template: StarterTemplate; onSelect: (t: StarterTemplate) => void; emphasized?: boolean; footnote?: string }`.
    Keep its classes. `emphasized` adds `border-2 border-primary` and one step larger title text,
    from the Tailwind scale, not a bracket value. `footnote` renders one more caption line.
    Wrap `onSelect` in `useCallback`.
  - Replace the `Start from a routine` block (still only when `!workout`) with three
    `<section aria-label=…>` blocks, each with its `Label`: `Up next` (`rotation[0]`, emphasized,
    full width), `Then` (`rotation.slice(1)` in the existing 2/3-column grid), `Other routines`
    (the others, no footnote). PPL cards' footnote is `Last ticked {date}` or `Not done yet`,
    from `lastTickedByTitle`.
  - `loadStarterTemplate`: look up `last = lastTickedByTitle(workouts, starter.title)` and load
    `fillWeightsFromLast(starter.exercises, last)`. Set a `weightsNote` state string, using the
    two exact copy strings, and render it as a caption under the routine sections. Clear it to
    `null` in the open/reset effect.
  - Leave `loadTemplate` (saved routines) untouched.

- [ ] **Step 5: Run the modal tests to make sure they pass**

  Run: `npx vitest run src/components/body/WorkoutModal.test.tsx`
  Expected: PASS, old and new.

- [ ] **Step 6: Check load, then run the whole frontend gate**

  Check CPU/RAM first. Then, from `frontend/`: `npx tsc --noEmit` (no output) and
  `npm run test -- --run`. Expected: every test passes. Today's count is in memory as about 250
  plus these. A failure that doesn't reproduce on a second, quiet run is the known load flake:
  say so; don't hide it.

- [ ] **Step 7: Commit**

  ```bash
  git add frontend/src/components/body/WorkoutModal.tsx frontend/src/components/body/WorkoutModal.test.tsx
  git commit -m "feat(workouts): show the next PPL day first and load its last weights"
  ```

---

### Task 3: Live check

- [ ] **Step 1:** Start the web app with the `run` skill and open it in the browser pane. Yoni
  signs in himself; Claude never types the password.
- [ ] **Step 2:** Open Add Workout. "Up next" is the day after Yoni's newest ticked PPL workout.
  He expects Push A today.
- [ ] **Step 3:** Tap "Up next". The weights match his last ticked workout of that title, and the
  note names it.
- [ ] **Step 4:** Stop the dev server. In the hand-back, name any step above that wasn't checked
  live.
