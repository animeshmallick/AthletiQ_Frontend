import { CloudRain, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { ApiError, errorMessage } from '@/lib/api';
import { formatLongDate } from '@/lib/format';
import { useCancelSession, useRestoreSession } from '@/lib/queries';

/** The server asks to confirm (409 with warnings) rather than refusing. */
export const asksToConfirm = (e: unknown) =>
  e instanceof ApiError && !!(e.details as { warnings?: unknown[] } | undefined)?.warnings;

/**
 * Marks a session as not happening (rain, holiday…) — it then doesn't count as an absence. It waits
 * in Missed sessions to be made up, or (the batch's own coach and admins) is cancelled for good.
 */
export function CancelSessionButton({
  batchId,
  date,
  compact = false,
  canCancelForGood = false,
}: {
  batchId: string;
  date: string;
  /** Icon-only, for tight rows. */
  compact?: boolean;
  /** The batch's own coach or an admin (not a substitute). */
  canCancelForGood?: boolean;
}) {
  const cancel = useCancelSession();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'later' | 'forGood'>('later');
  const [asked, setAsked] = useState<{ reason: string; message: string } | null>(null);
  const forGood = canCancelForGood && mode === 'forGood';
  const send = (reason: string, confirm = false) =>
    cancel.mutate(
      { batchId, date, reason, ...(forGood ? { forGood } : {}), ...(confirm ? { confirm } : {}) },
      {
        onSuccess: () => {
          toast.success(forGood ? 'Session cancelled for good' : 'Session cancelled', {
            description: forGood
              ? 'Listed under Missed sessions → Cancelled.'
              : 'It waits in Missed sessions to be made up.',
          });
          setOpen(false);
          setAsked(null);
          setMode('later');
        },
        onError: (e) => {
          if (asksToConfirm(e)) {
            setOpen(false);
            setAsked({ reason, message: errorMessage(e) });
          } else toast.error('Could not cancel session', { description: errorMessage(e) });
        },
      },
    );
  return (
    <>
      {compact ? (
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Cancel session"
          title="Cancel session (rain, holiday…)"
          className="size-7 rounded-lg text-muted-foreground pointer-coarse:size-7 [&_svg:not([class*=size-])]:size-3.5"
          onClick={() => setOpen(true)}
        >
          <CloudRain />
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <CloudRain /> Cancel session
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setMode('later');
        }}
        title="Cancel this session?"
        description={
          forGood
            ? `No attendance will be taken for ${formatLongDate(date)} and it won't be made up: its students simply don't have this session. Fees are not affected. It can be reopened from Missed sessions → Cancelled.`
            : `No attendance will be taken for ${formatLongDate(date)}. Students won't be marked absent and it won't count in weekly reports. Fees are not affected. It then waits in Missed sessions to be rescheduled or made up.`
        }
        confirmLabel={forGood ? 'Cancel for good' : 'Cancel session'}
        destructive
        requireReason
        reasonLabel="Reason (e.g. heavy rain, holiday)"
        loading={cancel.isPending}
        onConfirm={(reason) => send(reason)}
      >
        {canCancelForGood && (
          <Segmented
            ariaLabel="Afterwards"
            value={mode}
            onChange={setMode}
            className="w-full"
            options={[
              { value: 'later', label: 'Make it up later', className: 'flex-1' },
              { value: 'forGood', label: 'Cancel for good', className: 'flex-1' },
            ]}
          />
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => {
          if (!o) {
            setAsked(null);
            setMode('later');
          }
        }}
        title="Cancel for good anyway?"
        description={asked?.message}
        confirmLabel="Cancel for good"
        destructive
        loading={cancel.isPending}
        onConfirm={() => asked && send(asked.reason, true)}
      />
    </>
  );
}

/** Puts a cancelled session back on. */
export function RestoreSessionButton({ batchId, date }: { batchId: string; date: string }) {
  const restore = useRestoreSession();
  return (
    <Button
      size="sm"
      variant="outline"
      loading={restore.isPending}
      onClick={() =>
        restore.mutate(
          { batchId, date },
          {
            onSuccess: () => toast.success('Session restored'),
            onError: (e) => toast.error(errorMessage(e)),
          },
        )
      }
    >
      <RotateCcw /> Restore session
    </Button>
  );
}
