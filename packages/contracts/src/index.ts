import { z } from "zod";

export const lessonSourceTypeSchema = z.enum(["txt", "markdown", "pdf", "docx"]);
export type LessonSourceType = z.infer<typeof lessonSourceTypeSchema>;

export const lessonImportRequestSchema = z.object({
  title: z.string().trim().min(1).max(160),
  subject: z.string().trim().max(120).optional(),
  language: z.string().trim().min(2).max(16).default("en"),
  sourceType: lessonSourceTypeSchema,
  originalFilename: z.string().trim().max(255).optional(),
  normalizedText: z.string().trim().min(1),
});
export type LessonImportRequest = z.infer<typeof lessonImportRequestSchema>;

export const lessonListItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  subject: z.string().nullable(),
  language: z.string(),
  sourceType: lessonSourceTypeSchema,
  originalFilename: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type LessonListItem = z.infer<typeof lessonListItemSchema>;

export const lessonImportResultSchema = z.object({
  lesson: lessonListItemSchema,
  duplicate: z.boolean(),
});
export const lessonIdSchema = z.string().uuid();
export const MAX_QUIZ_QUESTIONS = 200;
export const MAX_LESSON_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_LESSON_TEXT_CHARS = 2_000_000;
export const questionCountSchema = z.number().int().min(1).max(MAX_QUIZ_QUESTIONS);
export const generateQuizRequestSchema = z.object({
  lessonId: lessonIdSchema,
  questionCount: questionCountSchema.default(8),
});

export const questionKindSchema = z.enum(["multiple-choice", "true-false"]);
export const difficultySchema = z.enum(["easy", "medium", "hard"]);
export const reviewStatusSchema = z.enum(["draft", "needs-review", "approved", "rejected"]);

export const generatedQuestionSchema = z.object({
  kind: questionKindSchema,
  prompt: z.string().trim().min(1).max(1000),
  explanation: z.string().trim().min(1).max(2000),
  topic: z.string().trim().min(1).max(120),
  difficulty: difficultySchema,
  confidence: z.enum(["low", "medium", "high"]),
  options: z.array(z.object({ text: z.string().trim().min(1).max(500), isCorrect: z.boolean() })).min(2).max(6),
  evidence: z.array(z.object({ quoteStart: z.number().int().nonnegative(), quoteEnd: z.number().int().positive() })).min(1),
}).superRefine((question, context) => {
  if (question.options.filter((option) => option.isCorrect).length !== 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "A question must have exactly one correct option", path: ["options"] });
  }
});
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export const quizGenerationResultSchema = z.object({
  title: z.string().trim().min(1).max(160),
  language: z.string().trim().min(2).max(16),
  difficulty: difficultySchema,
  questions: z.array(generatedQuestionSchema).min(1).max(MAX_QUIZ_QUESTIONS),
});
export type QuizGenerationResult = z.infer<typeof quizGenerationResultSchema>;

// Provider-facing shape uses block-relative citations; the desktop resolves quotes
// to absolute source offsets before applying generatedQuestionSchema.
export const modelQuizOutputSchema = z.object({
  title: z.string(),
  language: z.string(),
  difficulty: difficultySchema,
  questions: z.array(z.object({
    kind: questionKindSchema,
    prompt: z.string(),
    explanation: z.string(),
    topic: z.string(),
    difficulty: difficultySchema,
    confidence: z.enum(["low", "medium", "high"]),
    options: z.array(z.object({ text: z.string(), isCorrect: z.boolean() })),
    evidence: z.array(z.object({ blockOrdinal: z.number().int().nonnegative(), quote: z.string() })),
  })),
});

// Runtime-compatible approved quiz contract. Edin's host consumes this shape
// when an approved teacher quiz becomes a game snapshot.
export const SessionPhase = z.enum(["lobby", "question", "reveal", "paused", "ended"]);
export type SessionPhase = z.infer<typeof SessionPhase>;

export const ApprovedQuestion = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(6),
  correctOption: z.number().int().nonnegative(),
  timeLimitMs: z.number().int().positive().max(10 * 60_000).default(10_000),
  explanation: z.string().trim().min(1).max(2000).optional(),
}).superRefine((question, context) => {
  if (question.correctOption >= question.options.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "correctOption is out of range" });
  }
});
export type ApprovedQuestion = z.infer<typeof ApprovedQuestion>;

export const sessionPlayModeSchema = z.enum(["fixed", "timed-repeat"]);
export type SessionPlayMode = z.infer<typeof sessionPlayModeSchema>;
export const MIN_SESSION_DURATION_MS = 60_000;
export const MAX_SESSION_DURATION_MS = 120 * 60_000;

export const GameSnapshot = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  questions: z.array(ApprovedQuestion).min(1),
  // Optional to preserve snapshots created before configurable session modes.
  sessionMode: sessionPlayModeSchema.optional(),
  sessionDurationMs: z.number().int().min(MIN_SESSION_DURATION_MS).max(MAX_SESSION_DURATION_MS).optional(),
}).superRefine((snapshot, context) => {
  if (snapshot.sessionMode === "timed-repeat" && snapshot.sessionDurationMs === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Timed repeat sessions require a duration", path: ["sessionDurationMs"] });
  }
});
export type GameSnapshot = z.infer<typeof GameSnapshot>;

export const nicknameModeSchema = z.enum(["student-choice", "assigned"]);
export type NicknameMode = z.infer<typeof nicknameModeSchema>;
export const teamAssignmentModeSchema = z.enum(["manual", "random"]);
export type TeamAssignmentMode = z.infer<typeof teamAssignmentModeSchema>;

// Runtime contracts shared by the teacher host and student browser. Keep these
// additive so the lesson/AI/review contracts above remain the single source of truth.
export const Player = z.object({
  id: z.string().min(1),
  displayName: z.string().trim().min(1).max(32),
  emblem: z.string().trim().min(1).max(32).optional(),
  teamId: z.string().min(1).optional(),
  teamName: z.string().min(1).max(32).optional(),
  connected: z.boolean(),
  joinedAt: z.number().int().nonnegative(),
});
export type Player = z.infer<typeof Player>;

export const JoinRequest = z.object({ displayName: Player.shape.displayName.optional(), emblem: Player.shape.emblem });
export const SessionCodeParam = z.object({ code: z.string().trim().length(6) });
export const CreateSessionRequest = z.object({ code: z.string().trim().length(6).optional(), snapshot: GameSnapshot });
export const ReconnectRequest = z.object({ playerId: Player.shape.id });
export const AnswerRequest = z.object({
  questionIndex: z.number().int().nonnegative(),
  optionIndex: z.number().int().nonnegative(),
  idempotencyKey: z.string().uuid(),
});
export type AnswerRequest = z.infer<typeof AnswerRequest>;
export const HttpAnswerRequest = AnswerRequest.extend({ playerId: Player.shape.id });
export type HttpAnswerRequest = z.infer<typeof HttpAnswerRequest>;
export const BonusPickRequest = z.object({ playerId: Player.shape.id, boxIndex: z.number().int().min(0).max(2) });
export const HackRequest = z.object({ playerId: Player.shape.id, targetId: Player.shape.id });
export const HttpCommandRequest = z.object({ command: z.unknown() });
export const HostCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set-timer"), timeLimitMs: z.number().int().min(1000).max(600_000) }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("end") }),
  z.object({ type: z.literal("lock-lobby"), locked: z.boolean() }),
  z.object({ type: z.literal("set-team-count"), teamCount: z.union([z.literal(0), z.number().int().min(2).max(6)]) }),
  z.object({ type: z.literal("set-team-assignment-mode"), teamAssignmentMode: teamAssignmentModeSchema }),
  z.object({ type: z.literal("set-nickname-mode"), nicknameMode: nicknameModeSchema }),
  z.object({ type: z.literal("rename-player"), playerId: Player.shape.id, displayName: Player.shape.displayName }),
  z.object({ type: z.literal("assign-player-team"), playerId: Player.shape.id, teamIndex: z.number().int().min(0).max(6) }),
  z.object({ type: z.literal("kick"), playerId: z.string().min(1) }),
  z.object({ type: z.literal("reveal") }),
  z.object({ type: z.literal("next") }),
]);
export type HostCommand = z.infer<typeof HostCommand>;

export const PublicQuestion = z.object({
  index: z.number().int().nonnegative(),
  prompt: z.string(),
  options: z.array(z.string()),
  deadlineAt: z.number().int().positive(),
  timeLimitMs: z.number().int().positive(),
  remainingMs: z.number().int().nonnegative().optional(),
});
export type PublicQuestion = z.infer<typeof PublicQuestion>;

// Database-free demo only. The quiz payload excludes answer keys, explanations,
// citations and scores; correctness is disclosed only after an answer submission.
export const StudentQuizPreview = z.object({
  title: z.string().min(1),
  attemptToken: z.string().uuid(),
  questions: z.array(PublicQuestion.pick({ prompt: true, options: true }).extend({ id: z.string().uuid() })).min(1),
});
export type StudentQuizPreview = z.infer<typeof StudentQuizPreview>;
export const StudentPreviewAnswerSubmission = z.object({
  attemptToken: z.string().uuid(),
  questionId: z.string().uuid(),
  optionIndex: z.number().int().nonnegative(),
});
export const StudentPreviewAnswerResult = z.object({
  correct: z.boolean(),
  correctAnswer: z.string().min(1),
});
export type StudentPreviewAnswerResult = z.infer<typeof StudentPreviewAnswerResult>;

export const PublicSessionState = z.object({
  code: z.string().length(6),
  // Quiz title for the student and projector screens (not secret: the class sees it on the projector).
  title: z.string().optional(),
  questionCount: z.number().int().positive(),
  sessionMode: sessionPlayModeSchema.optional(),
  sessionDurationMs: z.number().int().positive().optional(),
  sessionDeadlineAt: z.number().int().positive().optional(),
  sessionRemainingMs: z.number().int().nonnegative().optional(),
  phase: SessionPhase,
  lobbyLocked: z.boolean(),
  teamCount: z.number().int().min(0).max(6).optional(),
  teamAssignmentMode: teamAssignmentModeSchema.optional(),
  nicknameMode: nicknameModeSchema.optional(),
  players: z.array(Player.extend({ answered: z.boolean().optional() })),
  question: PublicQuestion.optional(),
  questionIndex: z.number().int().nonnegative().optional(),
  revealUntil: z.number().int().positive().optional(),
  answeredCount: z.number().int().nonnegative(),
  reveal: z.object({ correctOption: z.number().int().nonnegative(), explanation: z.string().optional() }).optional(),
});
export type PublicSessionState = z.infer<typeof PublicSessionState>;
export const SocketEvents = { join: JoinRequest, answer: AnswerRequest, hostCommand: HostCommand } as const;
export type ScoreBreakdown = { base: number; speedBonus: number; streakBonus: number; total: number };
export function calculateScore(correct: boolean, elapsedMs: number, timeLimitMs: number, streak: number): ScoreBreakdown {
  if (!correct) return { base: 0, speedBonus: 0, streakBonus: 0, total: 0 };
  const boundedElapsed = Math.max(0, Math.min(elapsedMs, timeLimitMs));
  const speedBonus = Math.round(60 * (1 - boundedElapsed / timeLimitMs));
  const streakBonus = Math.min(40, Math.max(0, streak) * 10);
  return { base: 1000, speedBonus, streakBonus, total: 1000 + speedBonus + streakBonus };
}

// Language models usually list the correct option first. Every game gets a fresh option order so that the
// position of the answer carries no information; the stored quiz keeps its original order.
export function shuffleOptions<T>(options: readonly T[], random: () => number = Math.random): T[] {
  const shuffled = [...options];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!];
  }
  return shuffled;
}

export const gameSnapshotFromApprovedQuestions = (input: {
  id: string;
  title: string;
  questions: Array<{
    id: string;
    prompt: string;
    options: Array<{ text: string; isCorrect: boolean }>;
    timeLimitMs?: number;
    explanation?: string;
  }>;
}, random: () => number = Math.random): GameSnapshot => GameSnapshot.parse({
  id: input.id,
  title: input.title,
  questions: input.questions.map((question) => {
    const options = shuffleOptions(question.options, random);
    return {
      id: question.id,
      prompt: question.prompt,
      options: options.map((option) => option.text),
      correctOption: options.findIndex((option) => option.isCorrect),
      timeLimitMs: question.timeLimitMs ?? 10_000,
      ...(question.explanation ? { explanation: question.explanation } : {}),
    };
  }),
});

export const reviewQuestionUpdateSchema = z.object({
  questionId: z.string().uuid(),
  prompt: z.string().trim().min(1).max(1000).optional(),
  explanation: z.string().trim().min(1).max(2000).optional(),
  reviewStatus: reviewStatusSchema,
});

export const reviewQuestionSaveSchema = z.object({
  questionId: z.string().uuid(),
  prompt: z.string().trim().min(1).max(1000),
  explanation: z.string().trim().min(1).max(2000),
  topic: z.string().trim().min(1).max(120),
  difficulty: difficultySchema,
  options: z.array(z.object({ text: z.string().trim().min(1).max(500), isCorrect: z.boolean() })).min(2).max(6),
}).superRefine((value, context) => {
  if (value.options.filter((option) => option.isCorrect).length !== 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Select exactly one correct answer.", path: ["options"] });
  }
});
export const manualQuestionCreateSchema = z.object({
  quizId: z.string().uuid(),
  kind: questionKindSchema,
  prompt: z.string().trim().min(1).max(1000),
  explanation: z.string().trim().min(1).max(2000),
  topic: z.string().trim().min(1).max(120),
  difficulty: difficultySchema,
  options: z.array(z.object({ text: z.string().trim().min(1).max(500), isCorrect: z.boolean() })).min(2).max(6),
}).superRefine((value, context) => {
  if (value.options.filter((option) => option.isCorrect).length !== 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Select exactly one correct answer.", path: ["options"] });
  }
});
export const questionReviewDecisionSchema = z.object({ questionId: z.string().uuid(), reviewStatus: z.enum(["approved", "rejected"]) });
export const questionIdSchema = z.string().uuid();
export const quizIdSchema = z.string().uuid();
export const quizReorderSchema = z.object({ quizId: quizIdSchema, orderedQuestionIds: z.array(z.string().uuid()).min(1).max(100) });

export const teacherIpcErrorSchema = z.object({ code: z.string(), message: z.string() });
export const teacherIpcResultSchema = <T extends z.ZodTypeAny>(data: T) => z.object({ ok: z.literal(true), data }).or(z.object({ ok: z.literal(false), error: teacherIpcErrorSchema }));

// ---- Item review warnings -------------------------------------------------------------------------------
// Rule-based checks for common item-writing flaws in generated questions, shown to the teacher before
// approval. They mirror the flaws found in the November 2026 classroom pilot.
export type ReviewWarningCode = "source-reference" | "lesson-plan" | "near-duplicate" | "uninformative-key" | "few-options";
export type ReviewWarning = { code: ReviewWarningCode; message: string; relatedIndex?: number };
type ReviewableQuestion = { prompt: string; options: Array<{ text: string; isCorrect: boolean }> };

const SOURCE_REFERENCE = [
  /\b(block|blloku|blloqe|section|seksioni)\s*#?\d+/i,
  /\bwhich (block|section|example)\b/i,
  /\b(example|shembull(?:i)?|figure|figura|table|tabela|slide|slajdi)\s*#?\d+/i,
  /\bcircled number\b|\bnumber\s*\d+\s+in the (lesson|text|document)\b/i,
  /\b(key facts|the summary|box model summary|provided (code )?example|the code example|the (above|following) (text|code|passage))\b/i,
];
const LESSON_PLAN = [
  /\b(coursework|homework|previous lesson|before teaching|review of the previous|lesson plan|class activity|uploaded? to github|after finishing the review)\b/i,
  /\b(detyr[aë] (e|të) shtëpisë|ora e kaluar|plani i orës|para mësimit)\b/i,
];
const UNINFORMATIVE_KEY = /^(the following( values)?|all of the above|none of the above|see above|as stated|të gjitha më lart|asnjë nga më lart)\.?$/i;
const STOP = new Set(["the", "a", "an", "of", "to", "in", "is", "are", "what", "which", "how", "does", "do", "for", "and", "or", "on", "at", "by", "with", "according", "lesson", "used", "can", "be", "that", "this", "it", "its", "të", "e", "i", "në", "dhe", "çfarë", "cili", "cila", "si"]);
const words = (text: string) => new Set(text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(w => w.length > 1 && !STOP.has(w)));
const jaccard = (a: Set<string>, b: Set<string>) => { const inter = [...a].filter(x => b.has(x)).length; const union = new Set([...a, ...b]).size; return union ? inter / union : 0; };

export function reviewWarnings(questions: ReviewableQuestion[]): ReviewWarning[][] {
  const keyText = (q: ReviewableQuestion) => q.options.find(o => o.isCorrect)?.text.trim() ?? "";
  const signature = questions.map(q => words(`${q.prompt} ${keyText(q)}`));
  return questions.map((q, index) => {
    const out: ReviewWarning[] = [];
    if (SOURCE_REFERENCE.some(re => re.test(q.prompt))) out.push({ code: "source-reference", message: "The question refers to part of the source document (a block, example, figure or summary) that students do not see." });
    if (LESSON_PLAN.some(re => re.test(`${q.prompt} ${keyText(q)}`))) out.push({ code: "lesson-plan", message: "The question is about the lesson plan or classroom procedure, not the subject." });
    const key = keyText(q); const keyWords = words(key); const promptWords = words(q.prompt);
    if (UNINFORMATIVE_KEY.test(key) || (keyWords.size >= 2 && [...keyWords].every(w => promptWords.has(w))))
      out.push({ code: "uninformative-key", message: "The correct answer only repeats the question or carries no content." });
    if (q.options.length < 4) out.push({ code: "few-options", message: `Only ${q.options.length} options; four plausible options measure knowledge better.` });
    for (let other = 0; other < questions.length; other++) {
      if (other === index) continue;
      const sameKey = key.length > 0 && key.toLowerCase() === keyText(questions[other]!).toLowerCase();
      const sim = jaccard(signature[index]!, signature[other]!);
      if (sim >= 0.5 || (sameKey && sim >= 0.3)) { out.push({ code: "near-duplicate", message: `Very similar to question ${other + 1}.`, relatedIndex: other }); break; }
    }
    return out;
  });
}
