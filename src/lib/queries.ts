/**
 * React Query hooks for every API resource. Pages only use these hooks — never `fetch` directly —
 * so caching, invalidation and loading states are consistent across the app.
 */
import { pollWhileActive } from '@/lib/idle';
import { pendingMarks, queueMarks } from './attendance-outbox';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { api, type PageMeta, type Session, ApiError } from './api';
import type {
  SessionOrigin,
  AcademySettings,
  AttendanceSheet,
  AttendanceStatus,
  AttendanceSummary,
  Batch,
  BatchDetail,
  CoachSession,
  DayOverviewSession,
  FeedbackTemplate,
  FeePlan,
  FinanceSummary,
  Invoice,
  InvoiceDetail,
  BatchPlanView,
  PlanOverviewItem,
  SessionPlanView,
  Substitution,
  SubstitutionInsights,
  Location,
  Registration,
  RosterEntry,
  StudentDetail,
  StudentListItem,
  TodaySession,
  User,
  WeeklyFeedback,
  TasksResponse,
  FundsOverview,
  FundTxn,
  Payee,
  SplitNode,
} from './types';

type Query = Record<string, unknown>;

export const keys = {
  users: (q?: Query) => ['users', q ?? {}] as const,
  locations: (q?: Query) => ['locations', q ?? {}] as const,
  feePlans: (q?: Query) => ['fee-plans', q ?? {}] as const,
  batches: (q?: Query) => ['batches', q ?? {}] as const,
  batch: (id: string) => ['batches', 'detail', id] as const,
  roster: (id: string, date: string) => ['batches', 'roster', id, date] as const,
  students: (q?: Query) => ['students', q ?? {}] as const,
  student: (id: string) => ['students', 'detail', id] as const,
  attendanceOverview: (date: string) => ['attendance', 'overview', date] as const,
  calendar: (from: string, to: string) => ['attendance', 'calendar', from, to] as const,
  attendanceSession: (batchId: string, date: string) =>
    ['attendance', 'session', batchId, date] as const,
  studentAttendance: (id: string, q: Query) => ['attendance', 'student', id, q] as const,
  register: (q: Query) => ['attendance', 'register', q] as const,
  coachToday: ['coach-sessions', 'today'] as const,
  coachSessions: (q: Query) => ['coach-sessions', q] as const,
  batchPlan: (batchId: string) => ['lessons', 'batch-plan', batchId] as const,
  sessionPlan: (batchId: string, date: string) => ['lessons', 'session', batchId, date] as const,
  feedbackTemplate: ['feedback', 'template'] as const,
  feedbackWeek: (q: Query) => ['feedback', 'week', q] as const,
  feedbackReport: (studentId: string, weekStart: string) =>
    ['feedback', 'report', studentId, weekStart] as const,
  feedbackHistory: (studentId: string) => ['feedback', 'history', studentId] as const,
  feedbackTrends: (studentId: string) => ['feedback', 'trends', studentId] as const,
  invoices: (q?: Query) => ['invoices', q ?? {}] as const,
  invoice: (id: string) => ['invoices', 'detail', id] as const,
  finance: (q: Query) => ['finance', 'summary', q] as const,
  projection: (days: number) => ['finance', 'projection', days] as const,
  registrations: (q: Query) => ['registrations', q] as const,
  settings: ['settings'] as const,
  jobRuns: ['job-runs'] as const,
  fundsOverview: (q: Query) => ['funds', 'overview', q] as const,
  fundTxns: (q: Query) => ['funds', 'txns', q] as const,
  payees: ['funds', 'payees'] as const,
};

/** Invalidate several key prefixes after a mutation. */
function useInvalidate() {
  const qc = useQueryClient();
  return (...prefixes: QueryKey[]) =>
    Promise.all(prefixes.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

// ─── Users / coaches ─────────────────────────────────────────────────────────

export const useUsers = (q: Query, opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: keys.users(q),
    queryFn: ({ signal }) => api.page<User[]>('/users', q, signal),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });

export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: {
      name: string;
      email: string;
      phone?: string | null;
      role: 'admin' | 'coach';
      roles?: ('admin' | 'coach')[];
    }) => api.post<{ user: User; inviteUrl: string; inviteExpiresAt: string }>('/users', body),
    onSuccess: () => invalidate(['users']),
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      email?: string;
      phone?: string | null;
      roles?: ('admin' | 'coach')[];
    }) => api.patch<User>(`/users/${id}`, body),
    onSuccess: () => invalidate(['users']),
  });
}

export function useSetUserStatus() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'active' | 'disabled' }) =>
      api.post<User>(`/users/${id}/status`, { status }),
    onSuccess: () => invalidate(['users']),
  });
}

export const useAccessLink = () =>
  useMutation({
    mutationFn: (id: string) =>
      api.post<{ type: 'invite' | 'password_reset'; url: string; expiresAt: string }>(
        `/users/${id}/access-link`,
      ),
  });

export const useUpdateProfile = () =>
  useMutation({
    mutationFn: (body: { name?: string; phone?: string | null }) =>
      api.patch<User>('/users/me', body),
  });

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api.post<Session>('/auth/change-password', body),
  });

// ─── Locations / fee plans / settings ────────────────────────────────────────

export const useLocations = (q: Query = {}) =>
  useQuery({
    queryKey: keys.locations(q),
    queryFn: ({ signal }) => api.get<Location[]>('/locations', q, signal),
  });

export function useSaveLocation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<Location> & { id?: string }) =>
      id ? api.patch<Location>(`/locations/${id}`, body) : api.post<Location>('/locations', body),
    onSuccess: () => invalidate(['locations'], ['batches']),
  });
}

export const useFeePlans = (q: Query = {}) =>
  useQuery({
    queryKey: keys.feePlans(q),
    queryFn: ({ signal }) => api.get<FeePlan[]>('/fee-plans', q, signal),
  });

/** Admin: the order fee plans are listed in (every plan, the built-in free plan aside). */
export function useReorderFeePlans() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.put('/fee-plans/order', { ids }),
    // Show the new order straight away; the list refetches after.
    onMutate: (ids) => {
      const rank = new Map(ids.map((id, i) => [id, i]));
      for (const [key, data] of qc.getQueriesData<FeePlan[]>({ queryKey: ['fee-plans'] }))
        if (Array.isArray(data))
          qc.setQueryData(
            key,
            [...data].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1)),
          );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['fee-plans'] }),
  });
}

export function useSaveFeePlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<FeePlan> & { id?: string }) =>
      id ? api.patch<FeePlan>(`/fee-plans/${id}`, body) : api.post<FeePlan>('/fee-plans', body),
    onSuccess: () => invalidate(['fee-plans'], ['batches'], ['students'], ['finance']),
  });
}

export const useSettings = () =>
  useQuery({
    queryKey: keys.settings,
    queryFn: () => api.get<AcademySettings>('/settings'),
    staleTime: 5 * 60_000,
  });

export function useSaveSettings() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Partial<AcademySettings>) => api.put<AcademySettings>('/settings', body),
    onSuccess: () => invalidate(keys.settings),
  });
}

// ─── Batches ─────────────────────────────────────────────────────────────────

export const useBatches = (q: Query = {}) =>
  useQuery({
    queryKey: keys.batches(q),
    queryFn: ({ signal }) => api.get<Batch[]>('/batches', q, signal),
  });

export const useBatch = (id: string | undefined) =>
  useQuery({
    queryKey: keys.batch(id ?? ''),
    queryFn: () => api.get<BatchDetail>(`/batches/${id}`),
    enabled: Boolean(id),
  });

export const useRoster = (id: string, date: string) =>
  useQuery({
    queryKey: keys.roster(id, date),
    queryFn: () =>
      api.get<{ date: string; students: RosterEntry[] }>(`/batches/${id}/roster`, { date }),
    enabled: Boolean(id),
  });

export function useSaveBatch() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string } & Record<string, unknown>) =>
      id ? api.patch<Batch>(`/batches/${id}`, body) : api.post<Batch>('/batches', body),
    onSuccess: () => invalidate(['batches'], ['users'], ['locations'], ['cycles'], ['me', 'tasks']),
  });
}

// ─── Students ────────────────────────────────────────────────────────────────

export const useStudents = (q: Query) =>
  useQuery({
    queryKey: keys.students(q),
    queryFn: ({ signal }) => api.page<StudentListItem[]>('/students', q, signal),
    placeholderData: keepPreviousData,
  });

const studentQuery = (id: string) => ({
  queryKey: keys.student(id),
  queryFn: () => api.get<StudentDetail>(`/students/${id}`),
});

export const useStudent = (id: string) => useQuery(studentQuery(id));

/** Warms the student detail cache on intent (touch/hover) so the page opens with data. */
export function usePrefetchStudent() {
  const qc = useQueryClient();
  return (id: string) => void qc.prefetchQuery({ ...studentQuery(id), staleTime: 30_000 });
}

function useStudentMutation<B>(fn: (body: B) => Promise<StudentDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (s) => {
      qc.setQueryData(keys.student(s.id), s);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['batches'] }),
        qc.invalidateQueries({ queryKey: ['attendance'] }),
        // Joining or leaving batches issues / stops invoices.
        qc.invalidateQueries({ queryKey: ['invoices'] }),
        qc.invalidateQueries({ queryKey: ['finance'] }),
        qc.invalidateQueries({ queryKey: ['funds'] }),
        qc.invalidateQueries({ queryKey: ['skills'] }),
        qc.invalidateQueries({ queryKey: ['cycles'] }),
        qc.invalidateQueries({ queryKey: ['feedback'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });
}

export const useCreateStudent = () =>
  useStudentMutation((body: Record<string, unknown>) => api.post<StudentDetail>('/students', body));
export const useUpdateStudent = (id: string) =>
  useStudentMutation((body: Record<string, unknown>) =>
    api.patch<StudentDetail>(`/students/${id}`, body),
  );
/** A batch to join, with this student's own price adjustments (the plan comes from the batch). */
export interface BatchPick {
  batchId: string;
  customMonthlyFee?: number | null;
  monthlyDiscount?: number;
}

/** Adds a student to another batch (billed separately from the day they join). */
export const useJoinBatch = (id: string) =>
  useStudentMutation((body: BatchPick & { effectiveFrom: string; reason?: string | null }) =>
    api.post<StudentDetail>(`/students/${id}/batches`, body),
  );
/** Changes one membership's custom fee / discount (from its next invoice). */
export const useUpdateMembership = (id: string) =>
  useStudentMutation(
    ({
      enrollmentId,
      ...body
    }: {
      enrollmentId: string;
      customMonthlyFee?: number | null;
      monthlyDiscount?: number;
    }) => api.patch<StudentDetail>(`/students/${id}/batches/${enrollmentId}`, body),
  );
/** Moves a membership to another batch; billing continues on the same day. */
export const useMoveMembership = (id: string) =>
  useStudentMutation(
    ({
      enrollmentId,
      ...body
    }: {
      enrollmentId: string;
      batchId: string;
      effectiveFrom: string;
      reason?: string | null;
    }) => api.post<StudentDetail>(`/students/${id}/batches/${enrollmentId}/move`, body),
  );
/** Ends one membership (its invoices stop). */
export const useLeaveBatch = (id: string) =>
  useStudentMutation(
    ({ enrollmentId, ...body }: { enrollmentId: string; leftOn: string; reason?: string | null }) =>
      api.post<StudentDetail>(`/students/${id}/batches/${enrollmentId}/leave`, body),
  );
export const useStudentLeave = (id: string) =>
  useStudentMutation((body: { leftOn: string; reason?: string | null }) =>
    api.post<StudentDetail>(`/students/${id}/leave`, body),
  );

export function useCancelMakeup(studentId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (makeupId: string) => api.delete(`/students/${studentId}/makeups/${makeupId}`),
    onSuccess: () => invalidate(keys.student(studentId), ['attendance']),
  });
}

// ─── Attendance ──────────────────────────────────────────────────────────────

/** Week (or longer) of day overviews for the calendar. */
export const useCalendar = (from: string, to: string) =>
  useQuery({
    queryKey: keys.calendar(from, to),
    queryFn: () =>
      api.get<{
        from: string;
        to: string;
        today: string;
        days: { date: string; sessions: DayOverviewSession[] }[];
      }>('/attendance/calendar', { from, to }),
    placeholderData: (prev) => prev, // keep the grid while moving between weeks
  });

export const useAttendanceOverview = (date: string) =>
  useQuery({
    queryKey: keys.attendanceOverview(date),
    queryFn: () =>
      api.get<{ date: string; sessions: DayOverviewSession[] }>('/attendance/overview', { date }),
  });

export const useAttendanceSheet = (batchId: string | undefined, date: string) =>
  useQuery({
    queryKey: keys.attendanceSession(batchId ?? '', date),
    queryFn: () => api.get<AttendanceSheet>('/attendance/session', { batchId, date }),
    enabled: Boolean(batchId),
    // Marks still waiting to sync (taken offline) stay visible over what the server has.
    select: (sheet) => {
      const waiting = batchId ? pendingMarks(batchId, date) : [];
      return waiting.length ? applyMarks(sheet, waiting) : sheet;
    },
  });

export function useSaveAttendance() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: {
      batchId: string;
      date: string;
      records: { studentId: string; status: AttendanceStatus; note?: string | null }[];
    }) => api.put<{ saved: number }>('/attendance/session', body),
    onSuccess: (_d, v) =>
      invalidate(
        keys.attendanceSession(v.batchId, v.date),
        ['attendance', 'overview'],
        ['attendance', 'student'],
      ),
  });
}

export type MarkRecord = {
  studentId: string;
  /** `null` clears the mark. */
  status: AttendanceStatus | null;
  note?: string | null;
};

/** Apply marks to a cached sheet (optimistic update). */
function applyMarks(sheet: AttendanceSheet, records: MarkRecord[]): AttendanceSheet {
  const by = new Map(records.map((r) => [r.studentId, r]));
  const students = sheet.students.map((s) => {
    const r = by.get(s.studentId);
    if (!r) return s;
    return { ...s, status: r.status, note: r.status ? (r.note ?? null) : null };
  });
  const summary = {
    total: students.length,
    present: 0,
    late: 0,
    absent: 0,
    excused: 0,
    unmarked: 0,
  };
  for (const s of students) summary[s.status ?? 'unmarked']++;
  return { ...sheet, students, summary };
}

/**
 * Coach marking: every tap saves at once. The sheet updates immediately and rolls back if the
 * save fails; the day's counts refresh once the last pending save lands.
 */
export function useMarkAttendance(batchId: string, date: string) {
  const qc = useQueryClient();
  const key = keys.attendanceSession(batchId, date);
  const mutationKey = ['attendance', 'mark', batchId, date];
  return useMutation({
    mutationKey,
    // No signal: keep the marks on the phone and sync them when the connection is back.
    mutationFn: async (records: MarkRecord[]): Promise<{ saved: number; queued?: boolean }> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueMarks(batchId, date, records);
        return { saved: 0, queued: true };
      }
      try {
        return await api.put<{ saved: number }>('/attendance/session', { batchId, date, records });
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          queueMarks(batchId, date, records);
          return { saved: 0, queued: true };
        }
        throw err;
      }
    },
    onMutate: async (records) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<AttendanceSheet>(key);
      if (prev) qc.setQueryData(key, applyMarks(prev, records));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: (data) => {
      // Kept on the phone: don't refetch (it would fail, or hide the marks until they sync).
      if (data?.queued) return;
      if (qc.isMutating({ mutationKey }) > 1) return;
      void Promise.all(
        [
          key,
          ['attendance', 'calendar'],
          ['attendance', 'overview'],
          ['attendance', 'student'],
          ['attendance', 'register'],
          ['session-changes'],
          ['cycles'],
          ['me', 'tasks'],
        ].map((queryKey) => qc.invalidateQueries({ queryKey })),
      );
    },
  });
}

export const useStudentAttendance = (id: string, q: { from?: string; to?: string }) =>
  useQuery({
    queryKey: keys.studentAttendance(id, q),
    queryFn: () =>
      api.get<{
        from: string;
        to: string;
        records: {
          date: string;
          status: AttendanceStatus;
          note: string | null;
          isMakeup: boolean;
          batchName: string;
        }[];
        summary: AttendanceSummary & { total: number; attendanceRate: number | null };
      }>(`/attendance/students/${id}`, q),
  });

export const useRegister = (q: { batchId?: string; from: string; to: string }) =>
  useQuery({
    queryKey: keys.register(q),
    queryFn: () =>
      api.get<{
        batch: { id: string; name: string };
        dates: string[];
        cancelled: Record<string, string>;
        students: {
          studentId: string;
          fullName: string;
          code: string;
          marks: Record<string, AttendanceStatus>;
        }[];
      }>('/attendance/register', q),
    enabled: Boolean(q.batchId),
  });

// ─── Coach sessions ──────────────────────────────────────────────────────────

export const useCoachToday = (enabled = true) =>
  useQuery({
    queryKey: keys.coachToday,
    queryFn: () => api.get<{ date: string; sessions: TodaySession[] }>('/coach-sessions/today'),
    enabled,
  });

/** Coach check-in at the venue (GPS). There is no check-out. */
export function useCheck() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: {
      batchId: string;
      latitude: number;
      longitude: number;
      accuracy?: number | null;
      note?: string | null;
    }) => api.post<{ session: CoachSession; message: string }>('/coach-sessions/check-in', body),
    // The attendance sheet unlocks, and the session counts as held.
    onSuccess: () =>
      invalidate(['coach-sessions'], ['attendance'], ['session-changes'], ['cycles'], ['batches']),
  });
}

export type CoachSessionRow = CoachSession & {
  coach: { id: string; name: string };
  batch: { id: string; name: string; startTime: string; endTime: string };
  location: { id: string; name: string; radiusMeters: number };
};

export const useCoachSessions = (q: Query) =>
  useQuery({
    queryKey: keys.coachSessions(q),
    queryFn: () =>
      api.get<{
        from: string;
        to: string;
        sessions: CoachSessionRow[];
        summary: {
          sessions: number;
          flagged: number;
          unreviewedFlagged: number;
          totalHours: number;
        };
      }>('/coach-sessions', q),
    placeholderData: keepPreviousData,
  });

export function useReviewSession() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string | null }) =>
      api.post(`/coach-sessions/${id}/review`, { note }),
    onSuccess: () => invalidate(['coach-sessions']),
  });
}

// ─── Lessons ─────────────────────────────────────────────────────────────────

/** Blocks as the API takes them (no ids). */
export type PlanBlocksBody = {
  name: string;
  color: string | null;
  minutes: number;
  drills: { name: string; minutes: number | null; reps: string | null; note: string | null }[];
}[];

export const usePlanOverview = () =>
  useQuery({
    queryKey: ['lessons', 'overview'] as const,
    queryFn: () => api.get<{ batches: PlanOverviewItem[] }>('/lessons/overview'),
  });

export const useBatchPlan = (batchId: string | undefined) =>
  useQuery({
    queryKey: keys.batchPlan(batchId ?? ''),
    queryFn: () => api.get<BatchPlanView>('/lessons/batch-plan', { batchId }),
    enabled: Boolean(batchId),
  });

export function useSaveBatchPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      batchId: string;
      focus: string | null;
      notes: string | null;
      blocks: PlanBlocksBody;
    }) => api.put<BatchPlanView>('/lessons/batch-plan', body),
    onSuccess: (data, v) => {
      qc.setQueryData(keys.batchPlan(v.batchId), data);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['lessons', 'overview'] }),
        qc.invalidateQueries({ queryKey: ['lessons', 'session'] }),
        qc.invalidateQueries({ queryKey: ['attendance', 'overview'] }),
        qc.invalidateQueries({ queryKey: ['me', 'tasks'] }),
      ]);
    },
  });
}

export function useCopyBatchPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { fromBatchId: string; toBatchIds: string[]; overwrite?: boolean }) =>
      api.post<{ copied: string[]; skipped: { batchId: string; reason: string }[] }>(
        '/lessons/batch-plan/copy',
        body,
      ),
    onSuccess: () => invalidate(['lessons'], ['attendance', 'overview'], ['me', 'tasks']),
  });
}

export const useSessionPlan = (batchId: string | undefined, date: string) =>
  useQuery({
    queryKey: keys.sessionPlan(batchId ?? '', date),
    queryFn: () => api.get<SessionPlanView>('/lessons/session', { batchId, date }),
    enabled: Boolean(batchId),
    placeholderData: keepPreviousData,
  });

export function useSaveSessionPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: {
      batchId: string;
      date: string;
      note: string | null;
      blocks: PlanBlocksBody;
    }) => api.put('/lessons/session', body),
    onSuccess: (_d, v) =>
      invalidate(
        keys.sessionPlan(v.batchId, v.date),
        ['lessons', 'overview'],
        ['attendance', 'overview'],
      ),
  });
}

export function useResetSessionPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (q: { batchId: string; date: string }) => api.delete('/lessons/session', q),
    onSuccess: (_d, v) =>
      invalidate(
        keys.sessionPlan(v.batchId, v.date),
        ['lessons', 'overview'],
        ['attendance', 'overview'],
      ),
  });
}

// ─── Feedback ────────────────────────────────────────────────────────────────

export const useFeedbackTemplate = () =>
  useQuery({
    queryKey: keys.feedbackTemplate,
    queryFn: () => api.get<FeedbackTemplate>('/feedback/template'),
    staleTime: Infinity,
  });

export type FeedbackBoardItem = {
  studentId: string;
  code: string;
  fullName: string;
  batchId: string;
  batchName: string;
  coachId: string;
  feedbackId: string | null;
  status: 'pending' | 'draft' | 'submitted';
  submittedAt: string | null;
  writtenBy: string | null;
};

export const useFeedbackWeek = (q: Query) =>
  useQuery({
    queryKey: keys.feedbackWeek(q),
    queryFn: () =>
      api.get<{
        weekStart: string;
        weekEnd: string;
        students: FeedbackBoardItem[];
        summary: { total: number; submitted: number; draft: number; pending: number };
      }>('/feedback/week', q),
    placeholderData: keepPreviousData,
  });

export const useFeedbackReport = (studentId: string, weekStart: string, batchId?: string) =>
  useQuery({
    queryKey: [...keys.feedbackReport(studentId, weekStart), batchId ?? null],
    queryFn: () =>
      api.get<{
        student: { id: string; code: string; fullName: string };
        weekStart: string;
        weekEnd: string;
        template: FeedbackTemplate;
        feedback: WeeklyFeedback | null;
        attendance: AttendanceSummary;
        editable: boolean;
        /** Feedback opens only after the week ends. */
        weekCompleted?: boolean;
        opensOn?: string;
      }>(`/feedback/students/${studentId}/weeks/${weekStart}`, { batchId }),
  });

export function useSaveFeedback(studentId: string, weekStart: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { answers: Record<string, unknown>; submit: boolean }) =>
      api.put<WeeklyFeedback>(`/feedback/students/${studentId}/weeks/${weekStart}`, body),
    onSuccess: () =>
      invalidate(
        keys.feedbackReport(studentId, weekStart),
        ['feedback', 'week'],
        keys.feedbackHistory(studentId),
        keys.feedbackTrends(studentId),
      ),
  });
}

export const useFeedbackHistory = (studentId: string) =>
  useQuery({
    queryKey: keys.feedbackHistory(studentId),
    queryFn: () =>
      api.get<(WeeklyFeedback & { coach: { id: string; name: string }; batchName: string })[]>(
        `/feedback/students/${studentId}`,
      ),
  });

export const useFeedbackTrends = (studentId: string) =>
  useQuery({
    queryKey: keys.feedbackTrends(studentId),
    queryFn: () =>
      api.get<{ id: string; label: string; points: { weekStart: string; value: number }[] }[]>(
        `/feedback/students/${studentId}/trends`,
      ),
  });

// ─── Invoices & finance ──────────────────────────────────────────────────────

export const useInvoices = (q: Query, enabled = true) =>
  useQuery({
    queryKey: keys.invoices(q),
    queryFn: ({ signal }) =>
      api.page<Invoice[], PageMeta & { totalAmount: number }>('/invoices', q, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useInvoice = (id: string | null) =>
  useQuery({
    queryKey: keys.invoice(id ?? ''),
    queryFn: () => api.get<InvoiceDetail>(`/invoices/${id}`),
    enabled: Boolean(id),
  });

function useInvoiceMutation<B>(fn: (body: B) => Promise<InvoiceDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (inv) => {
      qc.setQueryData(keys.invoice(inv.id), inv);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['invoices'] }),
        qc.invalidateQueries({ queryKey: ['finance'] }),
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['funds'] }),
        // Dues on the renewals, student and batch pages.
        qc.invalidateQueries({ queryKey: ['cycles'] }),
        qc.invalidateQueries({ queryKey: ['batches'] }),
      ]);
    },
  });
}

export const useMarkPaid = (id: string) =>
  useInvoiceMutation(
    (body: {
      mode: string;
      reference?: string | null;
      paidOn: string;
      note?: string | null;
      heldBy?: 'collector' | 'academy';
      /** For people who are both admin and coach: the role they're receiving it in. */
      receivedAs?: 'admin' | 'coach';
    }) => api.post<InvoiceDetail>(`/invoices/${id}/payments`, body),
  );

export const useReversePayment = (id: string) =>
  useInvoiceMutation(
    ({
      paymentId,
      action,
      reason,
    }: {
      paymentId: string;
      action: 'revert' | 'refund';
      reason: string;
    }) => api.post<InvoiceDetail>(`/invoices/${id}/payments/${paymentId}/${action}`, { reason }),
  );

export const useCancelInvoice = (id: string) =>
  useInvoiceMutation((reason: string) =>
    api.post<InvoiceDetail>(`/invoices/${id}/cancel`, { reason }),
  );

/** Admin: a written-off invoice is collected after all. */
export const useRestoreCancelled = (id: string) =>
  useInvoiceMutation((reason: string) =>
    api.post<InvoiceDetail>(`/invoices/${id}/restore-cancelled`, { reason }),
  );

export const useRestoreLost = (id: string) =>
  useInvoiceMutation((reason: string) =>
    api.post<InvoiceDetail>(`/invoices/${id}/restore-lost`, { reason }),
  );

export const useShareInvoice = () =>
  useMutation({
    mutationFn: (id: string) =>
      api.post<{ message: string; pdfUrl: string; whatsappUrl: string; expiresAt: string }>(
        `/invoices/${id}/share`,
      ),
  });

export const useFinance = (q: Query) =>
  useQuery({
    queryKey: keys.finance(q),
    queryFn: () => api.get<FinanceSummary>('/finance/summary', q),
    placeholderData: keepPreviousData,
  });

export const useProjection = (days: number) =>
  useQuery({
    queryKey: keys.projection(days),
    queryFn: () =>
      api.get<{
        from: string;
        to: string;
        totalAmount: number;
        invoices: {
          studentId: string;
          code: string;
          fullName: string;
          batchName: string | null;
          issueDate: string;
          amount: number;
        }[];
      }>('/finance/projection', { days }),
  });

// ─── Registrations / admin ───────────────────────────────────────────────────

export const useRegistrations = (q: Query) =>
  useQuery({
    queryKey: keys.registrations(q),
    queryFn: () =>
      api.page<
        Registration[],
        PageMeta & { pending: { pendingStudents: number; pendingCoaches: number } }
      >('/registrations', q),
    placeholderData: keepPreviousData,
  });

export function useReviewRegistration() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      action,
      body,
    }: {
      id: string;
      action: 'approve' | 'reject';
      body?: Record<string, unknown>;
    }) => api.post(`/registrations/${id}/${action}`, body ?? {}),
    onSuccess: () =>
      invalidate(
        ['registrations'],
        ['students'],
        ['users'],
        ['batches'],
        ['cycles'],
        ['invoices'],
        ['finance'],
      ),
  });
}

export type AuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: string; name: string } | null;
};

// ─── Activity (audit trail, request log, failures) ───────────────────────────
// Admins see the whole academy; coaches see only their own activity.

export type ActivityLog = AuditLog & {
  actorId: string | null;
  actor: { id: string; name: string; role?: string } | null;
};
type Count = { n: number };
export type ActivityPerson = { id: string; name: string; role: string; n: number };
export type ActivityInsights = {
  from: string;
  to: string;
  /** Set for hour windows (e.g. the last 3 hours). */
  since?: string | null;
  /** Short windows: actions per slice (e.g. every 5 minutes), oldest first. */
  byBucket?: { at: string; n: number }[] | null;
  totals: {
    events: number;
    people: number;
    records: number;
    sensitive: number;
    activeDays: number;
    perDay: number;
    previous: number;
    change: number | null;
  };
  busiestDay: ({ date: string } & Count) | null;
  busiestHour: number | null;
  byDay: ({ date: string } & Count)[];
  byHour: number[];
  byEntity: ({ entityType: string } & Count)[];
  byAction: ({ action: string } & Count)[];
  byActor: ActivityPerson[];
  notable: ActivityLog[];
};
export type RouteStat = {
  method: string;
  route: string;
  n: number;
  failed: number;
  avgMs: number;
  maxMs: number;
};
export type RequestInsights = {
  totals: {
    total: number;
    writes: number;
    failed: number;
    avgMs: number;
    p95Ms: number;
    people: number;
  };
  byRoute: RouteStat[];
  slowest: RouteStat[];
  byPerson: (ActivityPerson & { failed: number })[];
};
export type ErrorInsights = {
  totals: { total: number; server: number; client: number; routes: number; users: number };
  byDay: ({ date: string; server: number } & Count)[];
  /** Hour of day (IST), 24 slots: the chart for a single day. */
  byHour?: ({ hour: number; server: number } & Count)[];
  /** Short windows: failures per slice (e.g. every 5 minutes), oldest first. */
  byBucket?: ({ at: string; server: number } & Count)[] | null;
  byStatus: ({ status: number } & Count)[];
  byCode: ({ code: string | null } & Count)[];
  byRoute: ({
    method: string;
    route: string;
    server: number;
    last: string;
    sample: string | null;
  } & Count)[];
};
export type ApiRequest = {
  id: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
  code: string | null;
  message: string | null;
  userId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  user: { id: string; name: string } | null;
};
export type ActivitySummary = {
  generatedAt: string;
  scope: 'academy' | 'self';
  totals: {
    events: number;
    people: number;
    records: number;
    activeDays: number;
    spanDays: number;
    sensitive: number;
    first: string | null;
    last: string | null;
  };
  busiestDay: ({ date: string } & Count) | null;
  busiestHour: number | null;
  byMonth: ({ month: string } & Count)[];
  byHour: number[];
  topActions: ({ action: string } & Count)[];
  topActors: ActivityPerson[];
  byEntity: ({ entityType: string } & Count)[];
  sensitive: ({ action: string } & Count)[];
  errors: { total: number; server: number; routes: number } | null;
  highlights: string[];
};
/** Dates covered, plus an exact start for windows shorter than whole days. */
type Range = { from: string; to: string; since?: string; bucket?: number };
const nextPage = (last: { meta?: PageMeta }) =>
  last.meta && last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined;

export const ACTIVITY_PAGE_SIZE = 50;
export const useActivityLogs = (q: Query) =>
  useInfiniteQuery({
    queryKey: ['activity', 'logs', q],
    queryFn: ({ pageParam, signal }) =>
      api.page<ActivityLog[]>(
        '/activity/logs',
        { ...q, page: pageParam, pageSize: ACTIVITY_PAGE_SIZE },
        signal,
      ),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });

export const useActivityInsights = (r: Range, enabled = true) =>
  useQuery({
    queryKey: ['activity', 'insights', r],
    queryFn: ({ signal }) => api.get<ActivityInsights>('/activity/insights', r, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useRequestInsights = (r: Range, enabled = true) =>
  useQuery({
    queryKey: ['activity', 'requests', r],
    queryFn: ({ signal }) => api.get<RequestInsights>('/activity/requests/insights', r, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

interface SpeedFigures {
  n: number;
  errors: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  /** Database trips per call, and how long one takes. */
  queries: number;
  queryMs: number | null;
  cacheable: number;
  cacheRate: number | null;
}
export type SpeedRoute = SpeedFigures & { method: string; route: string; totalMs: number };
export interface AppSpeedInsights {
  by: 'day' | 'hour';
  totals: SpeedFigures;
  series: (SpeedFigures & { at: string })[];
  spread: { upTo: number | null; n: number }[];
  slowest: SpeedRoute[];
  mostTrips: SpeedRoute[];
  mostTime: SpeedRoute[];
}

export const useAppSpeed = ({ from, to, since }: Range) =>
  useQuery({
    queryKey: ['activity', 'speed', from, to, since ?? null],
    queryFn: ({ signal }) =>
      api.get<AppSpeedInsights>('/activity/performance', { from, to, since }, signal),
    placeholderData: keepPreviousData,
  });

export interface ServerHealth {
  score: number;
  availability: number | null;
  outages: { from: string; to: string; minutes: number }[];
  byHour: { hour: number; cpu: number | null }[];
  now: {
    cpu: number;
    steal: number;
    load: number;
    cores: number;
    memTotal: number;
    memUsed: number;
    swapTotal: number;
    swapUsed: number;
    diskTotal: number;
    diskFree: number;
    appMem: number;
    appLimit: number | null;
    dbMs: number | null;
    dbConnections: number;
    dbWaiting: number;
    /** How long requests waited for the app (worst 1%), ms. */
    lagMs: number;
    uptime: number;
  };
  problems: { key: string; level: 'critical' | 'warning'; title: string; detail: string }[];
  diskDaysLeft: number | null;
  summary: {
    readings: number;
    cpuAvg: number | null;
    cpuMax: number | null;
    cpuP95: number | null;
    stealMax: number | null;
    memMax: number | null;
    swapMax: number | null;
    appMax: number | null;
    lagMax: number | null;
    dbAvg: number | null;
    dbMax: number | null;
    dbDown: number;
    waitingMax: number | null;
  };
  series: {
    at: string;
    cpu: number;
    cpuMax: number;
    mem: number;
    app: number;
    disk: number;
    dbMs: number | null;
    lag: number | null;
  }[];
  build: {
    version: { commit: string | null };
    deployment: {
      deployedAt: string | null;
      rollback: boolean;
      previousVersion: string | null;
    };
    server: { uptime: string; node: string };
  };
}

export const useServerHealth = ({ from, to, since }: Range) =>
  useQuery({
    queryKey: ['activity', 'server', from, to, since ?? null],
    queryFn: ({ signal }) => api.get<ServerHealth>('/activity/server', { from, to, since }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: pollWhileActive(60_000),
  });

export type ClientEventKind =
  | 'crash'
  | 'error'
  | 'update'
  | 'freeze'
  | 'stuck'
  | 'api'
  | 'network'
  | 'console'
  | 'reload'
  | 'slow'
  | 'offline'
  | 'shown'
  | 'device';

export interface ClientErrorInsights {
  scope: 'academy' | 'self';
  totals: {
    events: number;
    groups: number;
    users: number;
    crashes: number;
    freezes: number;
    api: number;
    console: number;
    reloads: number;
    offline: number;
  };
  byKind: { kind: ClientEventKind; n: number }[];
  byPlatform: { platform: string; n: number }[];
  byDay: { date: string; n: number }[];
  groups: {
    fingerprint: string;
    kind: ClientEventKind;
    message: string;
    stack: string | null;
    details: Record<string, unknown> | null;
    n: number;
    users: number;
    firstSeen: string;
    lastSeen: string;
    screens: string[] | null;
    versions: string[] | null;
    platforms: string[];
  }[];
  recent: {
    id: string;
    at: string;
    kind: ClientEventKind;
    message: string;
    screen: string | null;
    platform: string;
    appVersion: string | null;
    online: boolean | null;
    count: number;
    details: Record<string, unknown> | null;
    fingerprint: string;
    user: { id: string; name: string } | null;
    role: string | null;
  }[];
}

/** Client-side logs (crashes, freezes, failed calls…) for a period of up to 30 days. */
export const useClientErrorInsights = (
  r: {
    from: string;
    to: string;
    since?: string;
    kind?: ClientEventKind;
    platform?: string;
  },
  enabled = true,
) =>
  useQuery({
    queryKey: ['activity', 'client-errors', r],
    queryFn: ({ signal }) => api.get<ClientErrorInsights>('/client-events/insights', r, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useErrorInsights = (r: Range, enabled = true) =>
  useQuery({
    queryKey: ['activity', 'errors', 'insights', r],
    queryFn: ({ signal }) => api.get<ErrorInsights>('/activity/errors/insights', r, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useApiErrors = (q: Range & Query, enabled = true) =>
  useInfiniteQuery({
    queryKey: ['activity', 'errors', 'list', q],
    queryFn: ({ pageParam, signal }) =>
      api.page<ApiRequest[]>(
        '/activity/errors',
        { ...q, page: pageParam, pageSize: ACTIVITY_PAGE_SIZE },
        signal,
      ),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    enabled,
  });

/** Every recorded change and failed request (newest first). */
export const useApiRequests = (q: Range & Query, enabled = true) =>
  useInfiniteQuery({
    queryKey: ['activity', 'requests', 'list', q],
    queryFn: ({ pageParam, signal }) =>
      api.page<ApiRequest[]>(
        '/activity/requests',
        { ...q, page: pageParam, pageSize: ACTIVITY_PAGE_SIZE },
        signal,
      ),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    enabled,
  });

/** Reads the whole log on the server (slow on a big log), so it runs only when asked. */
export const useActivitySummary = () =>
  useMutation({ mutationFn: () => api.post<ActivitySummary>('/activity/summary', {}) });

export const useJobRuns = () =>
  useQuery({
    queryKey: keys.jobRuns,
    queryFn: () =>
      api.get<
        {
          id: string;
          jobName: string;
          runDate: string;
          trigger: string;
          status: string;
          stats: Record<string, unknown> | null;
          error: string | null;
          startedAt: string;
          finishedAt: string | null;
        }[]
      >('/admin/jobs/runs'),
  });

export function useRunInvoiceJob() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () =>
      api.post<{ ran: boolean; stats?: { invoicesCreated: number }; reason?: string }>(
        '/admin/jobs/invoices/run',
      ),
    onSuccess: () => invalidate(keys.jobRuns, ['invoices'], ['finance']),
  });
}

// ─── Session cancellations, rejoin, delete, invoice adjustments ──────────────

export function useCancelSession() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      batchId,
      ...body
    }: {
      batchId: string;
      date: string;
      reason: string;
      /** Not made up at all: straight to Missed sessions → Cancelled. */
      forGood?: boolean;
      confirm?: boolean;
    }) => api.post(`/batches/${batchId}/cancellations`, body),
    onSuccess: () =>
      invalidate(
        ['attendance'],
        ['coach-sessions'],
        ['lessons', 'session'],
        ['feedback'],
        ['batches'],
        ['session-changes'],
        ['cycles'],
        ['me', 'tasks'],
      ),
  });
}

export function useRestoreSession() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ batchId, date }: { batchId: string; date: string }) =>
      api.delete(`/batches/${batchId}/cancellations/${date}`),
    onSuccess: () =>
      invalidate(
        ['attendance'],
        ['coach-sessions'],
        ['lessons', 'session'],
        ['feedback'],
        ['batches'],
        ['session-changes'],
        ['cycles'],
        ['me', 'tasks'],
      ),
  });
}

export const useRejoinStudent = (id: string) =>
  useStudentMutation((body: { rejoinDate: string; batches: BatchPick[]; reason?: string | null }) =>
    api.post<StudentDetail>(`/students/${id}/rejoin`, body),
  );

export function useDeleteStudent() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/students/${id}`),
    onSuccess: () => invalidate(['students'], ['batches']),
  });
}

export const useAdjustInvoice = (id: string) =>
  useInvoiceMutation((body: { discountAmount: number; reason: string }) =>
    api.post<InvoiceDetail>(`/invoices/${id}/adjust`, body),
  );

/** Pending tasks + badge counts; refreshed every 5 minutes and when the app regains focus. */
export const useTasks = () =>
  useQuery({
    queryKey: ['me', 'tasks'] as const,
    queryFn: () => api.get<TasksResponse>('/me/tasks'),
    // Not every minute, and not while nobody is using the app: the database must be able to pause.
    refetchInterval: pollWhileActive(10 * 60_000),
    staleTime: 20_000,
  });

// ─── Dashboard insights ─────────────────────────────────────────────────────

export interface Dashboard {
  today: string;
  people: {
    activeStudents: number;
    newThisMonth: number;
    leftThisMonth: number;
    activeCoaches: number;
    activeBatches: number;
    fillRate: number | null;
  };
  attendance: {
    rate30d: number | null;
    attended: number;
    absent: number;
    trend: { date: string; rate: number | null }[];
  };
  myMonth: { sessions: number; hours: number; onTimeRate: number | null; flagged: number } | null;
  feedback: { total: number; submitted: number; draft: number; pending: number } | null;
  batchHealth: {
    id: string;
    name: string;
    coachName: string;
    enrolled: number;
    capacity: number | null;
    fill: number | null;
    attendanceRate: number | null;
  }[];
  coaches: {
    id: string;
    name: string;
    batches: number;
    students: number;
    sessions: number;
    hours: number;
    onTimeRate: number | null;
    flagged: number;
  }[];
  needsAttention: {
    studentId: string;
    fullName: string;
    attended: number;
    counted: number;
    rate: number;
  }[];
  birthdays: { studentId: string; fullName: string; inDays: number; turning: number }[];
}

export const useDashboard = () =>
  useQuery({
    queryKey: ['dashboard'] as const,
    queryFn: () => api.get<Dashboard>('/dashboard'),
    staleTime: 60_000,
  });

// ─── Fee split & money ───────────────────────────────────────────────────────

export function useSaveSplit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ planId, sections }: { planId: string; sections: SplitNode[] }) =>
      api.put<SplitNode[]>(`/fee-plans/${planId}/split`, { sections }),
    onSuccess: () => invalidate(['fee-plans']),
  });
}

export const usePayees = (enabled = true) =>
  useQuery({
    queryKey: keys.payees,
    queryFn: () => api.get<Payee[]>('/funds/payees'),
    enabled,
  });

export function useSavePayee() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<Payee> & { id?: string }) =>
      id ? api.patch<Payee>(`/funds/payees/${id}`, body) : api.post<Payee>('/funds/payees', body),
    onSuccess: () => invalidate(['funds'], ['fee-plans']),
  });
}

export const useFundsOverview = (q: { from: string; to: string }) =>
  useQuery({
    queryKey: keys.fundsOverview(q),
    queryFn: () => api.get<FundsOverview>('/funds/overview', q),
    placeholderData: keepPreviousData,
  });

export const useFundTxns = (q: Query) =>
  useQuery({
    queryKey: keys.fundTxns(q),
    queryFn: ({ signal }) => api.page<FundTxn[]>('/funds/txns', q, signal),
    placeholderData: keepPreviousData,
  });

export type FundAction = 'handovers' | 'expenses' | 'payouts' | 'income';

export function useFundAction(action: FundAction) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<FundTxn>(`/funds/${action}`, body),
    onSuccess: () => invalidate(['funds']),
  });
}

export type Payable = {
  /** Cash the caller holds (coaches); null for admins. */
  cash: number | null;
  payees: { id: string; name: string; owed: number }[];
};

/** Payees the caller may pay: coaches get only those linked to their batches. */
export const usePayable = (enabled = true) =>
  useQuery({
    queryKey: ['funds', 'payable'],
    queryFn: ({ signal }) => api.get<Payable>('/funds/payable', undefined, signal),
    enabled,
  });

export function useReverseFundTxn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<FundTxn>(`/funds/txns/${id}/reverse`, { reason }),
    onSuccess: () => invalidate(['funds']),
  });
}

export function useResplit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { feePlanId?: string; from: string; to: string }) =>
      api.post<{ updated: number }>('/funds/resplit', body),
    onSuccess: () => invalidate(['funds'], ['invoices']),
  });
}

// ─── Substitute coaches ──────────────────────────────────────────────────────

export const useSubstitutions = (q: { status?: string; batchId?: string; from?: string } = {}) =>
  useQuery({
    queryKey: ['substitutions', 'list', q] as const,
    queryFn: () => api.get<Substitution[]>('/substitutions', q),
    placeholderData: keepPreviousData,
  });

export const useSubstitutionInsights = (q: { from: string; to: string }) =>
  useQuery({
    queryKey: ['substitutions', 'insights', q] as const,
    queryFn: () => api.get<SubstitutionInsights>('/substitutions/insights', q),
    placeholderData: keepPreviousData,
  });

export const useSubstituteCoaches = () =>
  useQuery({
    queryKey: ['substitutions', 'coaches'] as const,
    queryFn: () => api.get<{ id: string; name: string }[]>('/substitutions/coaches'),
    staleTime: 5 * 60_000,
  });

/** Everything a substitution touches: lists, insights, batches, the calendar and tasks. */
const SUB_KEYS = [
  ['substitutions'],
  ['batches'],
  ['attendance'],
  ['coach-sessions'],
  ['me', 'tasks'],
] as const;

export function useCreateSubstitution() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: {
      batchId: string;
      substituteCoachId: string;
      fromDate: string;
      toDate: string;
      reason?: string | null;
    }) => api.post<Substitution>('/substitutions', body),
    onSuccess: () => invalidate(...SUB_KEYS),
  });
}

export function useReviewSubstitution() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      action,
      note,
    }: {
      id: string;
      action: 'approve' | 'reject' | 'cancel';
      note?: string | null;
    }) => api.post<Substitution>(`/substitutions/${id}/${action}`, { note }),
    onSuccess: () => invalidate(...SUB_KEYS),
  });
}

// ─── Payee insights ──────────────────────────────────────────────────────────

export interface PayeeSummary extends Payee {
  owedNow: number;
  unpaidDays: number;
  earned: number;
  paid: number;
  lastPayout: { date: string; amount: number } | null;
  expectedMonthly: number;
  plans: number;
  students: number;
}

export interface PayeeHistoryItem {
  id: string;
  kind: 'share' | 'payout';
  date: string;
  amount: number;
  title: string;
  detail: string | null;
  reversed: boolean;
  reversalReason: string | null;
  balance: number;
  invoice?: { id: string; number: string } | null;
  student?: { id: string; name: string } | null;
}

export interface PayeeSource {
  id: string;
  name: string;
  amount: number;
  count: number;
}

export interface PayeeInsights {
  payee: Payee & { createdAt: string };
  period: { from: string | null; to: string | null };
  summary: {
    owedNow: number;
    unpaidSince: string | null;
    unpaidDays: number;
    earned: number;
    paid: number;
    opening: number;
    closing: number;
    avgMonthly: number;
    lifetimeEarned: number;
    lifetimePaid: number;
    payouts: number;
    shares: number;
    students: number;
    lastPayout: { date: string; amount: number } | null;
    expectedMonthly: number;
    payoutRate: number | null;
  };
  monthly: { month: string; earned: number; paid: number }[];
  sources: { byBatch: PayeeSource[]; byPlan: PayeeSource[]; byStudent: PayeeSource[] };
  plans: {
    id: string;
    name: string;
    monthlyFee: number;
    isActive: boolean;
    perStudent: number;
    students: number;
    expectedMonthly: number;
    batches: { id: string; name: string; students: number; expected: number }[];
  }[];
  history: PayeeHistoryItem[];
}

export const usePayeeSummaries = (range: { from: string; to: string }) =>
  useQuery({
    queryKey: ['funds', 'payees', 'summary', range],
    queryFn: ({ signal }) => api.get<PayeeSummary[]>('/funds/payees/summary', range, signal),
    placeholderData: keepPreviousData,
  });

export const usePayeeInsights = (id: string | null, range: { from: string; to: string }) =>
  useQuery({
    queryKey: ['funds', 'payees', id, 'insights', range],
    queryFn: ({ signal }) => api.get<PayeeInsights>(`/funds/payees/${id}/insights`, range, signal),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });

// ─── Batch insights (details page) ───────────────────────────────────────────

export interface BatchSessionInfo {
  date: string;
  startTime: string;
  endTime: string;
  cancelled: string | null;
  substitute: string | null;
  marked: number;
  present: number;
  checkedIn: boolean;
  onTime: boolean | null;
  hasPlan: boolean;
  /** Regular, moved here from another day/time, or an extra session. */
  origin?: SessionOrigin;
}

export interface BatchRosterEntry {
  studentId: string;
  enrollmentId: string;
  code: string;
  registrationNo: number | null;
  fullName: string;
  phone: string;
  guardianName: string | null;
  gender: 'male' | 'female' | 'other' | null;
  dateOfBirth: string | null;
  joinedBatch: string;
  joinedAcademy: string;
  daysInBatch: number;
  attendance: { marked: number; present: number; rate: number | null };
  lastAttended: string | null;
  fees: {
    /** Amounts are null for coaches. */
    monthly: number | null;
    due: number | null;
    overdue: number | null;
    /** hidden: a substitute doesn't see fees. */
    status: 'overdue' | 'due' | 'paid' | 'free' | 'hidden';
    unpaidInvoiceId: string | null;
    lastPaidAt: string | null;
  };
  level: { name: string | null; code: string | null; month: string; average: number } | null;
  assessedThisMonth: boolean;
}

export interface BatchInsights {
  summary: {
    students: number;
    capacity: number;
    seatsLeft: number;
    attendanceRate: number | null;
    sessions30: {
      scheduled: number;
      held: number;
      cancelled: number;
      missed: number;
      covered: number;
      withPlan: number;
    };
    checkIns30: { total: number; onTime: number; rate: number | null };
    skills: {
      assessedThisMonth: number;
      levels: { code: string | null; name: string | null; students: number }[];
    };
    movement90: { joined: number; left: number };
    fees: {
      hidden?: boolean;
      studentsOverdue: number;
      studentsDue: number;
      money: {
        expectedMonthly: number;
        monthIssued: number;
        monthCollected: number;
        outstanding: number;
        overdue: number;
      } | null;
    };
  };
  trend: { week: string; sessions: number; marked: number; present: number; rate: number | null }[];
  upcoming: BatchSessionInfo[];
  recent: BatchSessionInfo[];
  roster: BatchRosterEntry[];
}

export const useBatchInsights = (id: string | undefined) =>
  useQuery({
    queryKey: [...keys.batch(id ?? ''), 'insights'],
    queryFn: ({ signal }) => api.get<BatchInsights>(`/batches/${id}/insights`, undefined, signal),
    enabled: Boolean(id),
  });
