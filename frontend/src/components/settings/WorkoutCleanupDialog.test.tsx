import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Workout } from '@/types/workout';
import { ApiError } from '@/core/api/client';
import { MAX_DELETES_PER_RUN, WorkoutCleanupDialog } from './WorkoutCleanupDialog';

const mocks = vi.hoisted(() => ({
  deleteWorkout: vi.fn(),
  refetchWorkouts: vi.fn(),
  downloadFile: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  state: { workouts: [] as unknown[], workoutsError: null as string | null },
}));

vi.mock('@/hooks/useWorkouts', () => ({
  useWorkouts: () => ({
    ...mocks.state,
    workoutsTruncated: false,
    refetchWorkouts: mocks.refetchWorkouts,
    deleteWorkout: mocks.deleteWorkout,
  }),
}));
vi.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ settings: { dateFormat: 'DD/MM/YYYY' } }) }));
vi.mock('@/lib/export', () => ({ downloadFile: mocks.downloadFile }));
vi.mock('@/components/shared/ToastProvider', () => ({ toast: { success: mocks.success, error: mocks.error } }));

const wo = (id: string, title: string, day: string, completed = true): Workout => ({
  id,
  title,
  date: new Date(`${day}T00:00:00`),
  type: 'strength',
  durationMinutes: 60,
  exercises: [{ name: 'Bench Press', sets: 2, reps: 5, weightPerSet: [80, 85], weight: 80 }],
  completed,
});

const onClose = vi.fn();

async function open() {
  const user = userEvent.setup();
  render(<WorkoutCleanupDialog onClose={onClose} />);
  await screen.findByRole('button', { name: /download backup/i });
  await waitFor(() => expect(screen.queryByText('Loading workouts...')).not.toBeInTheDocument());
  return user;
}

async function backUpAndDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /download backup/i }));
  await user.click(screen.getByRole('button', { name: /2\. delete/i }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
}

describe('WorkoutCleanupDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteWorkout.mockResolvedValue(undefined);
    mocks.refetchWorkouts.mockResolvedValue(undefined);
    mocks.state.workoutsError = null;
    mocks.state.workouts = [
      wo('old-push', 'Push A', '2026-12-01'),
      wo('new-push', 'Push A', '2026-12-10'),
      wo('pull', 'Pull A', '2026-12-11'),
      wo('planned', 'Legs A', '2026-12-30', false),
    ];
  });

  it('deletes only what is not kept, planned workouts included', async () => {
    const user = await open();
    await backUpAndDelete(user);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.deleteWorkout.mock.calls.flat().sort()).toEqual(['old-push', 'planned']);
  });

  it('cannot delete before a backup, and the backup holds every workout with its weights', async () => {
    const user = await open();
    expect(screen.getByRole('button', { name: /2\. delete/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /download backup/i }));

    const saved = JSON.parse(mocks.downloadFile.mock.calls[0][0]);
    expect(saved.workouts).toHaveLength(4);
    expect(saved.workouts[0]).toMatchObject({ date: '2026-12-01', exercises: [{ weightPerSet: [80, 85] }] });
    expect(screen.getByRole('button', { name: /2\. delete/i })).toBeEnabled();
    expect(mocks.deleteWorkout).not.toHaveBeenCalled();
  });

  it('names the days with nothing to keep, and lets another workout be kept', async () => {
    const user = await open();
    expect(screen.getByText(/No ticked workout for Legs A, Push B, Pull B, Legs B/)).toBeInTheDocument();

    const legs = screen.getByText('Legs A').closest('li')!;
    await user.click(within(legs).getByRole('checkbox'));
    await backUpAndDelete(user);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.deleteWorkout.mock.calls.flat()).toEqual(['old-push']);
  });

  it('stops at the first failure and says how many are gone', async () => {
    mocks.deleteWorkout.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new ApiError('slow down', 429));
    const user = await open();
    await backUpAndDelete(user);

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringMatching(/Stopped after 1 of 2.*15 minutes/)));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('counts a workout that is already gone as deleted', async () => {
    mocks.deleteWorkout.mockRejectedValueOnce(new ApiError('Workout not found', 404));
    const user = await open();
    await backUpAndDelete(user);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.deleteWorkout).toHaveBeenCalledTimes(2);
  });

  it('stays under the API request limit in one run', async () => {
    mocks.state.workouts = Array.from({ length: MAX_DELETES_PER_RUN + 5 }, (_, i) => wo(`w${i}`, 'Upper Body', '2026-11-01'));
    const user = await open();
    await backUpAndDelete(user);

    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith(expect.stringMatching(/other 5/)));
    expect(mocks.deleteWorkout).toHaveBeenCalledTimes(MAX_DELETES_PER_RUN);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers no delete when the list could not be loaded', async () => {
    mocks.state.workoutsError = 'Could not load workouts.';
    render(<WorkoutCleanupDialog onClose={onClose} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load workouts.');
    expect(screen.getByRole('button', { name: /download backup/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /2\. delete/i })).toBeDisabled();
  });
});
