# Push/Pull/Legs rotation: next day first, weights from last time — Shaping Notes

> **Changed 2026-12-23, by the owner.** *Saving* a day now moves "Up next" on, and deleting that
> workout moves it back; ticking no longer matters. Weights come from the day's newest saved
> workout that has any. Where the notes below say "ticked", this replaces it.

> **Changed by the owner, 2026-12-23, after a clickable mockup. Where this differs from the text
> below, or from `plan.md`, this wins.**
>
> - The picker offers **only the next day**. The "Then" list with the other five days is gone; the
>   non-split starters sit behind a closed "Other routines" button.
> - It stays on that day until it is **ticked**. Dates never move it.
> - The Legs cards no longer mention rest days. He takes them when it suits.
> - Two split days ticked on one date: the cycle continues after the later of them. "Either is
>   acceptable" was fine with six cards on screen, but one card could offer a day already done.
> - With no history to go by (still loading, or failed), no day is offered, because a guess would
>   switch under the user once the history arrives.

## Why this exists

The owner trains on the six-day Push/Pull/Legs A/B split that became the default starter in
`2f84289`, but not on a fixed weekly schedule: the days move around from week to week.
Today "Add Workout" shows every routine in one grid (`WorkoutModal.tsx:1078`) and he picks
the day by hand, then types every weight in again, because starter routines carry no weights.

He wants the app to know where he is in the cycle, and to fill in the weights he lifted last
time.

## Goals

- Opening "Add Workout" shows the **next day of the cycle first**, then the other five in
  cycle order.
- The cycle is the six starters in the order they are defined today:
  `Push A → Pull A → Legs A → Push B → Pull B → Legs B → Push A …`
- Loading a day fills each exercise's **weights** from the last ticked time you did **that same
  day** (Push A from the last Push A, not from Push B or Upper Body).

## Non-goals

- Syncing across devices, or any server-side state. He said it only has to work on this phone.
- A schedule, rest days or reminders. The rest days stay in the Legs cards' descriptions.
- Letting the user define his own cycle or reorder it.
- The Expo client. It has no routine picker today (`mobile/src/screens/WorkoutFormScreen.tsx`),
  so this is web/PWA only.

## Anti-goals

- The cycle moving on a day that wasn't done. Only a ticked workout moves it; a workout that was
  opened and saved but not ticked leaves "Up next" where it was.
- The cycle getting stuck with no way out. A day with a skipped set can still be ticked from its
  card (`WorkoutCard.tsx:42`), so the user can always move it on by hand.
- Changing what a saved routine loads. Routines the user saved himself, with his own weights,
  load exactly as they do today.

## Approaches

**Where "last done" comes from**

1. **From workout history (picked).** The most recent **ticked** workout whose title is one of
   the six (trimmed, case-insensitive) sets the position; the day after it is first. If none of the six
   appears in the history, the cycle starts at Push A. No new storage. The history is already
   loaded in the modal (`useWorkouts`, `WorkoutModal.tsx:721`), newest first
   (`backend/src/models/workout.ts:67`), and the pager's bound
   (`packages/shared/src/api/pagination.ts:12-13`, 5,000 rows) only ever drops the oldest.
2. **A "last done" pointer in localStorage.** Matches "only this phone", but it has to be updated
   on every save, edit and delete, and a workout logged by voice, on the web or through MCP
   would not move it. Rejected.
3. **A server-side setting.** Ruled out by the owner: no cross-device need.

**What counts as done: a ticked workout, `completed: true`.** The owner's decision, 2026-12-19,
reversing Claude's first pick ("any saved workout"): the cycle has to follow what was actually
done. A workout is ticked either from the circle on its card (`WorkoutCard.tsx:42`) or by ticking
every set in the logger, which sets `completed` (`WorkoutModal.tsx:373`).

**Weights**

1. **Weights only, from the last ticked workout with the same title (picked; the owner's
   decision, 2026-12-19).** Each exercise is matched by name inside that one workout. Set *n*
   takes its set *n* weight; if it had fewer sets, the remaining sets repeat its last weight. Sets
   and reps stay as the program defines them.
2. **Weights per exercise from the most recent time that exercise appears in any workout**, via the
   existing `previousByName` / `getPrevious` (`WorkoutModal.tsx:735-749`). Claude's first pick.
   Rejected by the owner: Bench Press in Upper Body or 5×5 is not the weight he wants for Push A.
3. **Copy the whole of last time** (sets, reps and weights), as the logger's `addExercise`
   already does (`WorkoutModal.tsx:474-480`). Rejected: a one-off change, such as an extra set,
   would carry into every later session.

## Decisions

- Cycle order is the order of `PPL_TEMPLATES` in `frontend/src/lib/workoutTemplates.ts`; the
  owner confirmed it, with Legs A third.
- Weights are filled only where the routine has none. The six starters never have weights;
  saved routines that have weights keep theirs.
- Weight fill uses the same same-title lookup for every starter routine, not only the six. The
  first time on a day, or an exercise that wasn't in last time's workout, stays empty, as today.
- The picker shows **"Up next"** as one prominent card, then **"Then"** with the other five in
  cycle order, then the remaining starter routines (Upper, Lower, Full Body, 5×5, Cable &
  Machine, Core) unchanged. It reuses the existing starter card markup; no new component.
- Only on a new workout (`!workout`), as the starter grid is today.

## Left to the builder

- Where the pure "rotate the six by history" function lives: next to `PPL_TEMPLATES` in
  `workoutTemplates.ts` is the obvious home, so it can be unit-tested without the modal.
- Workouts added this session are appended to the end of the cached list
  (`useWorkouts.ts`, `addMutation`), so "most recent" must sort by date rather than trust list
  order. Two of the six on the same date is an edge case: either is acceptable.
- Ticking the card with a skipped set, then toggling any set in the logger, recomputes
  `completed` from the sets (`WorkoutModal.tsx:373`) and un-ticks it. That is today's behaviour
  and stays; it is noted here because it now moves the cycle back.
- Test cases at minimum: empty history → Push A first; last ticked was Legs B → Push A first;
  last ticked was Pull A → Legs A first; a newer unticked Push A does not move it; an older Push B
  after a newer Pull A in list order still yields Legs A; Push A's weights come from the last
  ticked Push A, not from a newer Upper Body with Bench Press; weights fill set by set and repeat
  the last; a saved routine's own weights are untouched.

## Acceptance

- A clickable prototype of the picker and the weight fill was shown in the conversation on
  2026-12-19, before approval.
- On the owner's phone, today, "Up next" shows **Push A**, then Pull A, Legs A, Push B,
  Pull B, Legs B.
- Loading a day shows the weights from the last ticked time that day was done, without typing.
