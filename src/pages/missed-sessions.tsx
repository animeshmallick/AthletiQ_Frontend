/**
 * Missed sessions: reschedule the whole session, make it up student by student in other batches
 * (free either way), or cancel it for good; it stays listed until every student has had it. Sessions
 * cancelled for good are listed apart and can be reopened. And, for admins, sessions that ended with
 * no check-in and no attendance, to be confirmed as missed or marked as held.
 */
import { Ban, CalendarCheck2, CalendarClock, CheckCircle2, RotateCcw, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useUser } from '@/app/auth';
import { asksToConfirm } from '@/components/cancel-session';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  ListSkeleton,
  PageHeader,
} from '@/components/common';
import { MakeupDialog } from '@/components/missed-makeups';
import { SessionChangeDialog } from '@/components/session-change';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { Badge, Card } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/api';
import {
  useMissedSessions,
  useResolveMissed,
  type CancelledSession,
  type MissedSession,
} from '@/lib/cycles';
import { formatLongDate, formatShortDate, formatTimeRange, plural } from '@/lib/format';

type Tab = 'open' | 'cancelled' | 'unconfirmed';
const label = (m: { batch: { name: string }; date: string }) =>
  `${m.batch.name} on ${formatShortDate(m.date)}`;

export function MissedSessionsPage() {
  const me = useUser();
  const isAdmin = me.role === 'admin';
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: Tab =
    asked === 'cancelled' ? 'cancelled' : asked === 'unconfirmed' ? 'unconfirmed' : 'open';
  const q = useMissedSessions();
  const resolve = useResolveMissed();
  const [makingUp, setMakingUp] = useState<MissedSession | null>(null);
  const [moving, setMoving] = useState<MissedSession | null>(null);
  const [closing, setClosing] = useState<MissedSession | null>(null);
  /** The server asked to confirm cancelling make-ups first. */
  const [confirmClose, setConfirmClose] = useState<{
    m: MissedSession;
    reason: string;
    message: string;
  } | null>(null);
  const [confirming, setConfirming] = useState<MissedSession | null>(null);
  const [reopening, setReopening] = useState<CancelledSession | null>(null);
  const list = tab === 'cancelled' ? [] : (q.data?.[tab] ?? []);
  const cancelled = q.data?.cancelled ?? [];
  const done = (msg: string, reset: () => void, description?: string) => ({
    onSuccess: () => {
      toast.success(msg, description ? { description } : undefined);
      reset();
    },
    onError: (e: unknown) => toast.error(errorMessage(e)),
  });
  /** The batch's own coach or an admin decides it won't be made up (not a substitute). */
  const mayCancel = (m: MissedSession) => isAdmin || m.batch.coach.id === me.id;

  const cancelForGood = (m: MissedSession, reason: string, confirm = false) =>
    resolve.mutate(
      {
        action: 'close',
        batchId: m.batch.id,
        date: m.date,
        reason,
        ...(confirm ? { confirm } : {}),
      },
      {
        onSuccess: () => {
          toast.success('Cancelled for good', { description: 'Listed under Cancelled.' });
          setClosing(null);
          setConfirmClose(null);
        },
        onError: (e) => {
          if (asksToConfirm(e)) {
            setClosing(null);
            setConfirmClose({ m, reason, message: errorMessage(e) });
          } else toast.error('Could not cancel it', { description: errorMessage(e) });
        },
      },
    );

  /** Where each student stands, e.g. "2 to make up · 1 booked · 3 done". */
  const progressOf = (m: MissedSession) => {
    const done = (m.madeUp ?? 0) + (m.excused ?? 0);
    const pending = m.pending ?? m.students;
    return [
      pending ? `${plural(pending, 'student')} to make up` : null,
      m.booked ? `${m.booked} booked` : null,
      done ? `${done} done` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const count = (n: number | undefined) => (q.data ? ` · ${n}` : '');
  return (
    <div>
      <PageHeader
        title="Missed sessions"
        description="Sessions nobody checked in to wait in Unconfirmed: mark them held, make them up, or cancel them. Cancelled sessions aren't made up. Fees don't change either way."
      />
      <Segmented
        ariaLabel="Show"
        value={tab}
        onChange={(v) => setParams(v === 'open' ? {} : { tab: v }, { replace: true })}
        className="mb-3 w-full sm:w-auto"
        options={[
          {
            value: 'unconfirmed',
            label: `Unconfirmed${count(q.data?.unconfirmed.length)}`,
            className: 'flex-1 sm:flex-none',
          },
          {
            value: 'open',
            label: `To make up${count(q.data?.open.length)}`,
            className: 'flex-1 sm:flex-none',
          },
          {
            value: 'cancelled',
            label: `Cancelled${count(cancelled.length)}`,
            className: 'flex-1 sm:flex-none',
          },
        ]}
      />
      {q.isPending ? (
        <ListSkeleton rows={4} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : tab === 'cancelled' ? (
        !cancelled.length ? (
          <EmptyState
            icon={<CheckCircle2 />}
            title="No cancelled sessions"
            description="Sessions cancelled for good, from 90 days back to 90 days ahead, are listed here."
          />
        ) : (
          <div className="grid gap-2.5 lg:grid-cols-2">
            {cancelled.map((c) => (
              <Card key={`${c.batch.id}:${c.date}`} className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/batches/${c.batch.id}`}
                      className="block truncate text-[15px] font-semibold hover:underline"
                    >
                      {c.batch.name}
                    </Link>
                    <p className="text-[13px] text-muted-foreground">
                      {formatLongDate(c.date)} · {formatTimeRange(c.startTime, c.endTime)}
                    </p>
                  </div>
                  <Badge variant="muted">
                    <Ban /> Cancelled
                  </Badge>
                </div>
                <p className="text-[12.5px] text-muted-foreground">
                  {isAdmin ? `${c.batch.coach.name} · ` : ''}
                  {plural(c.students, 'student')}
                  {c.originalDate !== c.date
                    ? ` · originally ${formatShortDate(c.originalDate)}`
                    : ''}
                </p>
                <p className="text-[12.5px]">
                  <span className="font-medium">{c.closedReason ?? c.reason}</span>
                  <span className="text-muted-foreground">
                    {c.closedBy ? ` · by ${c.closedBy}` : ''}
                    {c.closedReason && c.closedReason !== c.reason
                      ? ` · cancelled earlier: ${c.reason}`
                      : ''}
                  </span>
                </p>
                {c.canReopen && (
                  <Button size="sm" variant="outline" onClick={() => setReopening(c)}>
                    <RotateCcw /> Make it up after all
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )
      ) : !list.length ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title={tab === 'open' ? 'Nothing to make up' : 'Every session is accounted for'}
        />
      ) : (
        <div className="grid gap-2.5 lg:grid-cols-2">
          {list.map((m) => (
            <Card key={`${m.batch.id}:${m.date}`} className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    to={`/batches/${m.batch.id}`}
                    className="block truncate text-[15px] font-semibold hover:underline"
                  >
                    {m.batch.name}
                  </Link>
                  <p className="text-[13px] text-muted-foreground">
                    {formatLongDate(m.date)} · {formatTimeRange(m.startTime, m.endTime)}
                  </p>
                </div>
                {tab === 'open' && (
                  <Badge
                    variant={m.overdue ? 'destructive' : m.pending === 0 ? 'default' : 'warning'}
                  >
                    {m.overdue
                      ? 'Past 30 days'
                      : m.pending === 0
                        ? 'Makeups booked'
                        : `By ${formatShortDate(m.coachUntil)}`}
                  </Badge>
                )}
              </div>
              <p className="text-[12.5px] text-muted-foreground">
                {isAdmin ? `${m.batch.coach.name} · ` : ''}
                {tab === 'open' ? progressOf(m) : plural(m.students, 'student')}
                {m.reason ? ` · ${m.reason}` : ''}
                {m.makeupOnly ? ' · rescheduled and held; their makeup fell through' : ''}
                {m.optional ? ' · optional: everyone gets the full count' : ''}
                {m.originalDate !== m.date
                  ? ` · originally ${formatShortDate(m.originalDate)}`
                  : ''}
              </p>
              {tab === 'open' ? (
                <>
                  {m.overdue && !isAdmin && (
                    <p className="text-[12.5px] text-destructive">
                      Past 30 days: ask an admin to reschedule it or book makeups.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {(isAdmin || !m.overdue) && !m.makeupOnly && (
                      <Button
                        size="sm"
                        variant={m.pending === 0 ? 'outline' : 'default'}
                        onClick={() => setMoving(m)}
                      >
                        <CalendarClock /> Reschedule all
                      </Button>
                    )}
                    {(isAdmin || !m.overdue) && (
                      <Button size="sm" variant="outline" onClick={() => setMakingUp(m)}>
                        <Users /> Student by student
                      </Button>
                    )}
                    {mayCancel(m) && !m.makeupOnly && (
                      <Button size="sm" variant="ghost" onClick={() => setClosing(m)}>
                        <Ban /> Cancel for good
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/attendance?batch=${m.batch.id}&date=${m.date}`}>
                      <CalendarCheck2 /> Held: mark attendance
                    </Link>
                  </Button>
                  {mayCancel(m) && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setConfirming(m)}>
                        <CalendarClock /> Make it up
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setClosing(m)}>
                        <Ban /> Cancel session
                      </Button>
                    </>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {makingUp && <MakeupDialog session={makingUp} onClose={() => setMakingUp(null)} />}
      {moving && (
        <SessionChangeDialog
          batch={{ ...moving.batch, startTime: moving.startTime, endTime: moving.endTime }}
          session={moving}
          missed
          onClose={() => setMoving(null)}
        />
      )}
      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Make it up?"
        description={
          confirming
            ? `${label(confirming)} was missed. It moves to To make up, to be rescheduled or made up student by student.`
            : ''
        }
        confirmLabel="Make it up"
        loading={resolve.isPending}
        onConfirm={() =>
          confirming &&
          resolve.mutate(
            { action: 'confirm', batchId: confirming.batch.id, date: confirming.date },
            done('Moved to To make up', () => setConfirming(null)),
          )
        }
      />
      <ConfirmDialog
        open={!!closing}
        onOpenChange={(o) => !o && setClosing(null)}
        title="Cancel for good?"
        description={
          closing
            ? `${label(closing)} won’t be made up for any of its students. Fees don’t change. It can be reopened from the Cancelled tab.`
            : ''
        }
        confirmLabel="Cancel for good"
        destructive
        requireReason
        loading={resolve.isPending}
        onConfirm={(reason) => closing && cancelForGood(closing, reason)}
      />
      <ConfirmDialog
        open={!!confirmClose}
        onOpenChange={(o) => !o && setConfirmClose(null)}
        title="Cancel for good anyway?"
        description={confirmClose?.message}
        confirmLabel="Cancel for good"
        destructive
        loading={resolve.isPending}
        onConfirm={() => confirmClose && cancelForGood(confirmClose.m, confirmClose.reason, true)}
      />
      <ConfirmDialog
        open={!!reopening}
        onOpenChange={(o) => !o && setReopening(null)}
        title="Make it up after all?"
        description={
          reopening
            ? `${label(reopening)} goes back to To make up, to be rescheduled or made up student by student.`
            : ''
        }
        confirmLabel="Reopen"
        loading={resolve.isPending}
        onConfirm={() =>
          reopening &&
          resolve.mutate(
            { action: 'reopen', batchId: reopening.batch.id, date: reopening.date },
            done('Back in To make up', () => setReopening(null)),
          )
        }
      />
    </div>
  );
}
