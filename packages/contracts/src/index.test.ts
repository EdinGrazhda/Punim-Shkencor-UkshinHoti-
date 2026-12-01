import { describe, expect, it } from "vitest";
import { GameSnapshot, HostCommand, JoinRequest, gameSnapshotFromApprovedQuestions, generatedQuestionSchema, reviewQuestionSaveSchema, reviewWarnings, shuffleOptions } from "./index.js";

// Math.floor(0.9999999 * (i + 1)) === i, so this "random" source leaves every option where it is.
const keepOrder = () => 0.9999999;

describe("teacher quiz contracts", () => {
  it("supports optional display names for assigned classroom aliases and validates lobby controls", () => {
    expect(JoinRequest.safeParse({ emblem: "Comet" }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "set-team-count", teamCount: 4 }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "set-team-count", teamCount: 1 }).success).toBe(false);
    expect(HostCommand.safeParse({ type: "set-team-assignment-mode", teamAssignmentMode: "manual" }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "set-team-assignment-mode", teamAssignmentMode: "random" }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "set-team-assignment-mode", teamAssignmentMode: "automatic" }).success).toBe(false);
    expect(HostCommand.safeParse({ type: "set-nickname-mode", nicknameMode: "assigned" }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "set-nickname-mode", nicknameMode: "unknown" }).success).toBe(false);
    expect(HostCommand.safeParse({ type: "rename-player", playerId: "student-1", displayName: "Ada Lovelace" }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "assign-player-team", playerId: "student-1", teamIndex: 2 }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "assign-player-team", playerId: "student-1", teamIndex: 0 }).success).toBe(true);
    expect(HostCommand.safeParse({ type: "assign-player-team", playerId: "student-1", teamIndex: 7 }).success).toBe(false);
  });

  it("accepts a question with exactly one correct answer and evidence", () => {
    expect(generatedQuestionSchema.safeParse({
      kind: "multiple-choice", prompt: "At what temperature does water freeze?", explanation: "The lesson states zero degrees.",
      topic: "Water", difficulty: "easy", confidence: "high",
      options: [{ text: "0°C", isCorrect: true }, { text: "10°C", isCorrect: false }],
      evidence: [{ quoteStart: 0, quoteEnd: 35 }],
    }).success).toBe(true);
  });

  it("rejects review edits without exactly one correct answer", () => {
    const parsed = reviewQuestionSaveSchema.safeParse({
      questionId: "ec830a17-1dd0-4ecb-8d40-ddc505646c13", prompt: "Question?", explanation: "Explanation.",
      topic: "Topic", difficulty: "medium",
      options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: true }],
    });
    expect(parsed.success).toBe(false);
  });

  it("exports approved questions in Edin's runtime snapshot shape", () => {
    expect(gameSnapshotFromApprovedQuestions({
      id: "quiz-1", title: "Water", questions: [{ id: "q-1", prompt: "Freezing point?", explanation: "The lesson states that water freezes at 0°C.", options: [{ text: "0°C", isCorrect: true }, { text: "100°C", isCorrect: false }] }],
    }, keepOrder)).toEqual({ id: "quiz-1", title: "Water", questions: [{ id: "q-1", prompt: "Freezing point?", options: ["0°C", "100°C"], correctOption: 0, timeLimitMs: 10_000, explanation: "The lesson states that water freezes at 0°C." }] });
  });

  it("keeps the Edin-optional explanation optional for existing approved quizzes", () => {
    expect(gameSnapshotFromApprovedQuestions({
      id: "quiz-2", title: "Without explanation", questions: [{ id: "q-2", prompt: "Question?", options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }] }],
    }, keepOrder)).toEqual({ id: "quiz-2", title: "Without explanation", questions: [{ id: "q-2", prompt: "Question?", options: ["A", "B"], correctOption: 0, timeLimitMs: 10_000 }] });
  });

  it("keeps existing snapshots fixed by default and requires a duration for repeat mode", () => {
    const fixed = { id: "quiz-fixed", title: "Fixed", questions: [{ id: "q1", prompt: "Question?", options: ["A", "B"], correctOption: 0 }] };
    expect(GameSnapshot.parse(fixed).sessionMode).toBeUndefined();
    expect(GameSnapshot.safeParse({ ...fixed, sessionMode: "timed-repeat" }).success).toBe(false);
    expect(GameSnapshot.parse({ ...fixed, sessionMode: "timed-repeat", sessionDurationMs: 10 * 60_000 })).toMatchObject({ sessionMode: "timed-repeat", sessionDurationMs: 10 * 60_000 });
    expect(GameSnapshot.safeParse({ ...fixed, sessionMode: "timed-repeat", sessionDurationMs: 30_000 }).success).toBe(false);
  });

  it("shuffles the options of every game and moves the correct index with them", () => {
    const question = { id: "q-1", prompt: "Which tag starts an ordered list?", options: [
      { text: "<ol>", isCorrect: true }, { text: "<ul>", isCorrect: false }, { text: "<li>", isCorrect: false }, { text: "<dl>", isCorrect: false }] };
    const reverse = () => 0; // swaps every position with index 0 in turn
    const snapshot = gameSnapshotFromApprovedQuestions({ id: "quiz-3", title: "Lists", questions: [question] }, reverse);
    const played = snapshot.questions[0]!;
    expect(played.options).toHaveLength(4);
    expect([...played.options].sort()).toEqual(["<dl>", "<li>", "<ol>", "<ul>"]);
    expect(played.options[played.correctOption]).toBe("<ol>");
    expect(played.correctOption).not.toBe(0);
  });

  it("spreads the correct answer over all positions across many games", () => {
    const options = [{ text: "right", isCorrect: true }, { text: "w1", isCorrect: false }, { text: "w2", isCorrect: false }, { text: "w3", isCorrect: false }];
    const counts = [0, 0, 0, 0];
    let seed = 42; // small deterministic LCG so the test never flakes
    const random = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let game = 0; game < 4000; game++) counts[shuffleOptions(options, random).findIndex((option) => option.isCorrect)]! += 1;
    for (const count of counts) expect(count).toBeGreaterThan(850);
    for (const count of counts) expect(count).toBeLessThan(1150);
  });
});

describe("item review warnings", () => {
  const q = (prompt: string, key: string, wrong = ["w1", "w2", "w3"]) => ({ prompt, options: [{ text: key, isCorrect: true }, ...wrong.map(text => ({ text, isCorrect: false }))] });
  const codes = (warnings: { code: string }[]) => warnings.map(w => w.code);

  it("flags references to the source document that students never see", () => {
    const [block, example, clean] = reviewWarnings([
      q("According to Block 32, how many kinds of lists are there in HTML?", "Three"),
      q("Which block describes a restart button example?", "Example 5"),
      q("How many kinds of lists are there in HTML?", "Three kinds: ordered, unordered and description"),
    ]);
    expect(codes(block!)).toContain("source-reference");
    expect(codes(example!)).toContain("source-reference");
    expect(codes(clean!)).not.toContain("source-reference");
  });

  it("flags lesson-plan questions, circular keys and too few options", () => {
    const [plan, circular, empty, yesNo] = reviewWarnings([
      q("How long should the review of the previous lesson last?", "5 minutes"),
      q("Which properties allow you to set padding for each side of an element?", "Padding properties for each side"),
      q("What values can all padding properties have?", "The following values"),
      { prompt: "Are negative margins allowed?", options: [{ text: "Yes", isCorrect: true }, { text: "No", isCorrect: false }] },
    ]);
    expect(codes(plan!)).toContain("lesson-plan");
    expect(codes(circular!)).toContain("uninformative-key");
    expect(codes(empty!)).toContain("uninformative-key");
    expect(codes(yesNo!)).toEqual(["few-options"]);
  });

  it("links near-duplicate questions to each other and leaves distinct ones alone", () => {
    const warnings = reviewWarnings([
      q("Where is margin positioned relative to a border?", "Outside"),
      q("What does border-radius do?", "Rounds corners"),
      q("In the box model, where is margin positioned relative to the border?", "Outside"),
    ]);
    expect(warnings[0]).toContainEqual(expect.objectContaining({ code: "near-duplicate", relatedIndex: 2 }));
    expect(warnings[2]).toContainEqual(expect.objectContaining({ code: "near-duplicate", relatedIndex: 0 }));
    expect(codes(warnings[1]!)).toEqual([]);
  });
});
