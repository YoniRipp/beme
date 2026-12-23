import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ConfirmationDialog } from '@/components/shared/ConfirmationDialog';
import { TruncationNotice } from '@/components/shared/TruncationNotice';
import { toast } from '@/components/shared/ToastProvider';
import { ApiError } from '@/core/api/client';
import { baselineWeek } from '@/features/body/rotation';
import { useSettings } from '@/hooks/useSettings';
import { useWorkouts } from '@/hooks/useWorkouts';
import { toLocalDateString } from '@/lib/dateRanges';
import { downloadFile } from '@/lib/export';
import { formatDate } from '@/lib/utils';
import type { Workout } from '@/types/workout';

/**
 * The API allows 200 requests per 15 minutes across the whole app. Going past it would lock the
 * user out of every screen, so one run stops short and says so.
 */
export const MAX_DELETES_PER_RUN = 150;

const plural = (n: number) => `${n} ${n === 1 ? 'workout' : 'workouts'}`;

function weightSummary(workout: Workout): string {
  const weighted = workout.exercises.filter(
    (e) => e.weight !== undefined || (e.weightPerSet ?? []).some((w) => w !== undefined),
  ).length;
  if (workout.exercises.length === 0) return 'no exercises';
  return weighted === 0 ? 'no weights' : `weights on ${weighted} of ${workout.exercises.length} exercises`;
}

/**
 * Keep one week of workouts and delete the rest.
 *
 * The newest ticked workout of each split day starts out kept; every row can be switched before
 * anything happens. There is no undo on the server, so Delete stays disabled until a backup of
 * the list on screen has been downloaded.
 *
 * Mount it only while it is open: that is what resets the choices and re-reads the list.
 */
export function WorkoutCleanupDialog({ onClose }: { onClose: () => void }) {
  const { workouts, workoutsError, workoutsTruncated, refetchWorkouts, deleteWorkout } = useWorkouts();
  const { settings } = useSettings();
  // The cache can be minutes old and hold less than the server does; never plan a delete on it.
  const [fresh, setFresh] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [backedUp, setBackedUp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void refetchWorkouts().finally(() => setFresh(true));
  }, [refetchWorkouts]);

  const week = useMemo(() => baselineWeek(workouts), [workouts]);
  const suggested = useMemo(() => new Set(week.flatMap((d) => (d.workout ? [d.workout.id] : []))), [week]);
  const missing = week.filter((d) => !d.workout).map((d) => d.title);
  const isKept = (id: string) => overrides[id] ?? suggested.has(id);

  const rows = useMemo(
    () =>
      [...workouts].sort(
        (a, b) =>
          Number(suggested.has(b.id)) - Number(suggested.has(a.id)) || b.date.getTime() - a.date.getTime(),
      ),
    [workouts, suggested],
  );
  const toDelete = rows.filter((w) => !isKept(w.id));
  const keptCount = rows.length - toDelete.length;
  const busy = progress !== null;
  const ready = fresh && !workoutsError;

  const handleBackup = () => {
    try {
      const day = toLocalDateString(new Date());
      const backup = {
        exportDate: new Date().toISOString(),
        workouts: workouts.map((w) => ({ ...w, date: toLocalDateString(w.date) })),
      };
      downloadFile(JSON.stringify(backup, null, 2), `trackvibe-workouts-${day}.json`);
      setBackedUp(true);
    } catch {
      toast.error('Could not create the backup. Nothing was deleted.');
    }
  };

  const handleDelete = async () => {
    const ids = toDelete.slice(0, MAX_DELETES_PER_RUN).map((w) => w.id);
    const left = toDelete.length - ids.length;
    let done = 0;
    setProgress({ done, total: ids.length });
    try {
      // One at a time, stopping at the first failure, which keeps "how many are gone" a
      // number we actually know.
      for (const id of ids) {
        try {
          await deleteWorkout(id);
        } catch (e) {
          // Already deleted somewhere else, which is the outcome that was asked for.
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        }
        done += 1;
        setProgress({ done, total: ids.length });
      }
      await refetchWorkouts();
      if (left > 0) {
        toast.success(`Deleted ${plural(done)}. Wait 15 minutes, then delete the other ${left}.`);
        setProgress(null);
        return;
      }
      toast.success(`Deleted ${plural(done)}, kept ${keptCount}`);
      onClose();
    } catch (e) {
      const reason =
        e instanceof ApiError && e.status === 429
          ? 'The server asked to slow down. Wait 15 minutes, then delete the rest.'
          : 'Try again to delete the rest.';
      await refetchWorkouts();
      toast.error(`Stopped after ${done} of ${ids.length}. ${reason}`);
      setProgress(null);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keep one week of workouts</DialogTitle>
            <DialogDescription>
              Keeps the last ticked workout of each split day, with its weights, to compare against.
              Everything unchecked is deleted, including planned workouts.
            </DialogDescription>
          </DialogHeader>

          {workoutsError ? (
            <p role="alert" className="text-sm text-destructive">{workoutsError}</p>
          ) : !ready ? (
            <p className="text-sm text-muted-foreground">Loading workouts...</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">You have no workouts to delete.</p>
          ) : (
            <>
              <TruncationNotice truncated={workoutsTruncated} />
              {missing.length > 0 && (
                <p className="rounded-xl bg-muted p-3 text-sm">
                  No ticked workout for {missing.join(', ')}. If you did one under another name or
                  without ticking it, check it below to keep it.
                </p>
              )}
              <ul aria-label="Workouts to keep" className="max-h-[40dvh] space-y-2 overflow-y-auto">
                {rows.map((w) => (
                  <li key={w.id}>
                    <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-3 py-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-primary"
                        checked={isKept(w.id)}
                        disabled={busy}
                        onChange={(e) => {
                          const keep = e.target.checked;
                          setOverrides((prev) => ({ ...prev, [w.id]: keep }));
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{w.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(w.date, settings.dateFormat)} · {w.completed ? 'done' : 'not ticked'} · {weightSummary(w)}
                        </span>
                      </span>
                      <span className={isKept(w.id) ? 'text-xs font-semibold text-primary' : 'text-xs text-destructive'}>
                        {isKept(w.id) ? 'Keep' : 'Delete'}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-sm font-semibold" aria-live="polite">
                {progress
                  ? `Deleting ${progress.done} of ${progress.total}...`
                  : `Keep ${keptCount}, delete ${toDelete.length}`}
              </p>
            </>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={handleBackup}
              disabled={!ready || busy || rows.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              {backedUp ? 'Download again' : '1. Download backup'}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              onClick={() => setConfirming(true)}
              disabled={!ready || busy || !backedUp || toDelete.length === 0}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              2. Delete {toDelete.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${plural(toDelete.length)}?`}
        message={`${plural(keptCount)} will be kept. Check that the backup file was saved first.`}
        warning="This cannot be undone. The app cannot load the backup file back in by itself."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
