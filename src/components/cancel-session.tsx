import { CloudRain, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api';
import { formatLongDate } from '@/lib/format';
import { useCancelSession, useRestoreSession } from '@/lib/queries';

/** The server asks to confirm (409 with warnings) rather than refusing. */
export const asksToConfirm = (e: unknown) =>
  e instanceof ApiError && !!(e.details as { warnings?: unknown[] } | undefined)?.warnings;

/**
 * Marks a session as not happening (rain, exams, holiday…): it doesn't count as an absence and isn't
 * made up (Missed sessions → Cancelled). A substitute's cancel waits in To make up for the batch's
 * own coach to decide. The server decides which, by who cancels.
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
  const [asked, setAsked] = useState<{ reason: string; message: string } | null>(null);
  const send = (reason: string, confirm = false) =>
    cancel.mutate(
      { batchId, date, reason, ...(confirm ? { confirm } : {}) },
      {
        onSuccess: () => {
          toast.success('Session cancelled', {
            description: canCancelForGood
              ? 'Listed under Missed sessions → Cancelled.'
              : 'The batch’s coach decides whether it is made up.',
          });
          setOpen(false);
          setAsked(null);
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
          title="Cancel session (rain, exams, holiday…)"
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
        onOpenChange={setOpen}
        title="Cancel this session?"
        description={
          canCancelForGood
            ? `No attendance will be taken for ${formatLongDate(date)} and it won't be made up: students aren't marked absent and fees are not affected. It's listed under Missed sessions → Cancelled. To hold it on another day, move it instead.`
            : `No attendance will be taken for ${formatLongDate(date)}. Students won't be marked absent and fees are not affected. The batch's coach then decides whether it is made up.`
        }
        confirmLabel="Cancel session"
        destructive
        requireReason
        reasonLabel="Reason (e.g. heavy rain, exams, holiday)"
        loading={cancel.isPending}
        onConfirm={(reason) => send(reason)}
      />
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(null)}
        title="Cancel it anyway?"
        description={asked?.message}
        confirmLabel="Cancel session"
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
