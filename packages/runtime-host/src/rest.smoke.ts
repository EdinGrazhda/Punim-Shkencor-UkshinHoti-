import assert from "node:assert/strict";
import { createRuntimeHost } from "./server.js";
import { hashPassword, issueTeacherSession } from "./teacher-auth.js";

const { app, teacherStore } = createRuntimeHost();
const snapshot = { id: "quiz-1", title: "Raid", questions: [{ id: "q1", prompt: "2+2?", options: ["3", "4"], correctOption: 1, timeLimitMs: 1000 }] };

const unauthenticatedCreate = await app.inject({ method: "POST", url: "/api/v1/sessions", payload: { code: "REST01", snapshot } });
assert.equal(unauthenticatedCreate.statusCode, 401);
const publicRegistration = await app.inject({ method: "POST", url: "/api/v1/teachers/register", payload: { name: "Ada Teacher", email: "ada@school.edu", password: "classroom-pass-123" } });
assert.equal(publicRegistration.statusCode, 404);
const studentRegistration = await app.inject({ method: "POST", url: "/api/v1/students/register", payload: { name: "Ada Student", email: "ada@student.edu", password: "student-pass-123" } });
assert.equal(studentRegistration.statusCode, 201);
assert.equal(studentRegistration.json().student.name, "Ada Student");
const initialLeaderboard = await app.inject({ method: "GET", url: "/api/v1/students/leaderboard" });
assert.equal(initialLeaderboard.statusCode, 200);
assert.deepEqual(initialLeaderboard.json().leaderboard[0], { id: `account:${studentRegistration.json().student.id}`, displayName: "Ada Student", score: 0, gamesPlayed: 0 });
const studentToken = studentRegistration.json().token as string;
const studentProfile = await app.inject({ method: "GET", url: "/api/v1/students/me", headers: { authorization: `Bearer ${studentToken}` } });
assert.equal(studentProfile.json().student.email, "ada@student.edu");
const duplicateStudent = await app.inject({ method: "POST", url: "/api/v1/students/register", payload: { name: "Ada Student", email: "ADA@student.edu", password: "student-pass-123" } });
assert.equal(duplicateStudent.statusCode, 409);
const studentLogin = await app.inject({ method: "POST", url: "/api/v1/students/login", payload: { email: "ADA@student.edu", password: "student-pass-123" } });
assert.equal(studentLogin.statusCode, 200);
const studentGameToken = studentLogin.json().token as string;
const studentLogout = await app.inject({ method: "POST", url: "/api/v1/students/logout", headers: { authorization: `Bearer ${studentToken}` } });
assert.equal(studentLogout.statusCode, 200);
assert.equal((await app.inject({ method: "GET", url: "/api/v1/students/me", headers: { authorization: `Bearer ${studentToken}` } })).statusCode, 401);
const admin = await teacherStore.create("Admin", "admin@school.edu", await hashPassword("admin-test-password"), "admin");
const adminToken = (await issueTeacherSession(teacherStore, admin)).token;
const adminLogin = await app.inject({ method: "POST", url: "/api/v1/teachers/login", payload: { email: "admin@school.edu", password: "admin-test-password" } });
assert.equal(adminLogin.json().teacher.role, "admin");
const noAdminAccess = await app.inject({ method: "GET", url: "/api/v1/admin/overview" });
assert.equal(noAdminAccess.statusCode, 401);
const adminCannotHost = await app.inject({ method: "POST", url: "/api/v1/sessions", headers: { authorization: `Bearer ${adminToken}` }, payload: { code: "ADMIN1", snapshot } });
assert.equal(adminCannotHost.statusCode, 403);
const createdTeacher = await app.inject({ method: "POST", url: "/api/v1/admin/teachers", headers: { authorization: `Bearer ${adminToken}` }, payload: { name: "Ada Teacher", email: "ADA@SCHOOL.EDU" } });
assert.equal(createdTeacher.statusCode, 201);
assert.equal(createdTeacher.json().teacher.email, "ada@school.edu");
assert.ok(createdTeacher.json().temporaryPassword);
const duplicateEmail = await app.inject({ method: "POST", url: "/api/v1/admin/teachers", headers: { authorization: `Bearer ${adminToken}` }, payload: { name: "Another Teacher", email: "ada@school.edu" } });
assert.equal(duplicateEmail.statusCode, 409);
const invalidLogin = await app.inject({ method: "POST", url: "/api/v1/teachers/login", payload: { email: "ada@school.edu", password: "wrong" } });
assert.equal(invalidLogin.statusCode, 401);
const login = await app.inject({ method: "POST", url: "/api/v1/teachers/login", payload: { email: "ada@school.edu", password: createdTeacher.json().temporaryPassword } });
assert.equal(login.statusCode, 200);
let teacherToken = login.json().token;
assert.equal(login.json().teacher.role, "teacher");
assert.equal(login.json().teacher.mustChangePassword, true);
const me = await app.inject({ method: "GET", url: "/api/v1/teachers/me", headers: { authorization: `Bearer ${teacherToken}` } });
assert.equal(me.json().teacher.name, "Ada Teacher");
const teacherCannotSeeAdmin = await app.inject({ method: "GET", url: "/api/v1/admin/overview", headers: { authorization: `Bearer ${teacherToken}` } });
assert.equal(teacherCannotSeeAdmin.statusCode, 403);
const blockedUntilPasswordChange = await app.inject({ method: "POST", url: "/api/v1/sessions", headers: { authorization: `Bearer ${teacherToken}` }, payload: { code: "REST01", snapshot } });
assert.equal(blockedUntilPasswordChange.statusCode, 403);
const changedPassword = await app.inject({ method: "POST", url: "/api/v1/teachers/change-password", headers: { authorization: `Bearer ${teacherToken}` }, payload: { currentPassword: createdTeacher.json().temporaryPassword, newPassword: "my-private-password-123" } });
assert.equal(changedPassword.statusCode, 200);
assert.equal(changedPassword.json().teacher.mustChangePassword, false);
const oldToken = teacherToken;
teacherToken = changedPassword.json().token;
const invalidated = await app.inject({ method: "GET", url: "/api/v1/teachers/me", headers: { authorization: `Bearer ${oldToken}` } });
assert.equal(invalidated.statusCode, 401);
const created = await app.inject({ method: "POST", url: "/api/v1/sessions", headers: { authorization: `Bearer ${teacherToken}` }, payload: { code: "REST01", snapshot } });
assert.equal(created.statusCode, 201);
const createdBody = created.json();
assert.equal(createdBody.state.phase, "lobby");
assert.ok(createdBody.hostToken);
const resumed = await app.inject({ method: "GET", url: "/api/v1/teachers/me/session", headers: { authorization: `Bearer ${teacherToken}` } });
assert.equal(resumed.json().session.code, "REST01");
const adminOverview = await app.inject({ method: "GET", url: "/api/v1/admin/overview", headers: { authorization: `Bearer ${adminToken}` } });
assert.equal(adminOverview.json().totals.teachers, 1);
assert.equal(adminOverview.json().games[0].code, "REST01");

const accountJoin = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/players", headers: { authorization: `Bearer ${studentGameToken}` }, payload: { displayName: "Ada Student", emblem: "Prism" } });
assert.equal(accountJoin.statusCode, 201);
const repeatedAccountJoin = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/players", headers: { authorization: `Bearer ${studentGameToken}` }, payload: { displayName: "Different Name", emblem: "Prism" } });
assert.equal(repeatedAccountJoin.statusCode, 200);
assert.equal(repeatedAccountJoin.json().player.id, accountJoin.json().player.id);
const joined = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/players", payload: { displayName: "Ada", emblem: "Shield" } });
assert.equal(joined.statusCode, 201);
assert.equal(joined.json().player.emblem, "Shield");
const playerId = joined.json().player.id;
const playerToken = joined.json().playerToken;

const blocked = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/commands", payload: { command: { type: "start" } } });
assert.equal(blocked.statusCode, 401);
const started = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/commands", headers: { authorization: `Bearer ${createdBody.hostToken}` }, payload: { command: { type: "start" } } });
assert.equal(started.statusCode, 200);
assert.equal(started.json().state.question.timeLimitMs, 1000);

const answered = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/answers", headers: { authorization: `Bearer ${playerToken}` }, payload: { playerId, questionIndex: 0, optionIndex: 1, idempotencyKey: "00000000-0000-4000-8000-000000000003" } });
assert.equal(answered.statusCode, 200);
assert.equal(answered.json().accepted, true);
assert.equal(answered.json().feedback, undefined);
const schoolLeaderboard = await app.inject({ method: "GET", url: "/api/v1/students/leaderboard" });
assert.equal(schoolLeaderboard.statusCode, 200);
assert.equal(schoolLeaderboard.json().leaderboard.find((row: { id: string }) => row.id === `account:${studentRegistration.json().student.id}`).gamesPlayed, 0);

const duplicate = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/answers", headers: { authorization: `Bearer ${playerToken}` }, payload: { playerId, questionIndex: 0, optionIndex: 1, idempotencyKey: "00000000-0000-4000-8000-000000000003" } });
assert.equal(duplicate.json().accepted, true);
assert.equal(duplicate.json().duplicate, true);

const hidden = await app.inject({ method: "GET", url: "/api/v1/sessions/REST01/me", headers: { authorization: `Bearer ${playerToken}`, "x-player-id": playerId } });
assert.equal(hidden.json().available, true);
assert.equal(hidden.json().answered, true);
for (const key of ["correct", "correctOption", "score", "questionScore", "xp", "streak"]) {
  assert.equal(hidden.json()[key], undefined, `player endpoint must hide ${key} before reveal`);
}
const revealed = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/commands", headers: { authorization: `Bearer ${createdBody.hostToken}` }, payload: { command: { type: "reveal" } } });
assert.equal(revealed.statusCode, 200);
assert.equal(revealed.json().state.reveal.correctOption, 1);
const revealedPlayerResult = await app.inject({ method: "GET", url: "/api/v1/sessions/REST01/me", headers: { authorization: `Bearer ${playerToken}`, "x-player-id": playerId } });
assert.equal(revealedPlayerResult.json().correctOption, 1);
assert.equal(revealedPlayerResult.json().correct, true);
assert.ok(revealedPlayerResult.json().score > 0);
// "next" is refused during the answer display; the runtime advances by itself afterwards.
const skipped = await app.inject({ method: "POST", url: "/api/v1/sessions/REST01/commands", headers: { authorization: `Bearer ${createdBody.hostToken}` }, payload: { command: { type: "next" } } });
assert.equal(skipped.statusCode, 409);
assert.equal(skipped.json().error, "reveal_in_progress");
let phase = revealed.json().state.phase;
for (const giveUpAt = Date.now() + 15_000; phase !== "ended" && Date.now() < giveUpAt;) {
  await new Promise(resolve => setTimeout(resolve, 200));
  phase = (await app.inject({ method: "GET", url: "/api/v1/sessions/REST01" })).json().phase;
}
assert.equal(phase, "ended");
const completedLeaderboard = await app.inject({ method: "GET", url: "/api/v1/students/leaderboard" });
assert.equal(completedLeaderboard.json().leaderboard.find((row: { id: string }) => row.id === `account:${studentRegistration.json().student.id}`).gamesPlayed, 1);
const blockedDetailedResults = await app.inject({ method: "GET", url: "/api/v1/sessions/REST01/host/results" });
assert.equal(blockedDetailedResults.statusCode, 401);
const detailedResults = await app.inject({ method: "GET", url: "/api/v1/sessions/REST01/host/results", headers: { authorization: `Bearer ${createdBody.hostToken}` } });
assert.equal(detailedResults.statusCode, 200);
const adaResult = detailedResults.json().leaderboard.find((row: { id: string }) => row.id === playerId);
const { responseMs, ...adaAnswer } = adaResult.answers[0];
assert.ok(Number.isInteger(responseMs) && responseMs >= 0, "host results must include the response time of each answer");
assert.deepEqual(adaAnswer, { questionIndex: 0, prompt: "2+2?", answered: true, selectedOption: 1, selectedAnswer: "4", correctOption: 1, correctAnswer: "4", correct: true, score: adaAnswer.score });

const loggedOut = await app.inject({ method: "POST", url: "/api/v1/teachers/logout", headers: { authorization: `Bearer ${teacherToken}` } });
assert.equal(loggedOut.statusCode, 200);
const afterLogout = await app.inject({ method: "GET", url: "/api/v1/teachers/me", headers: { authorization: `Bearer ${teacherToken}` } });
assert.equal(afterLogout.statusCode, 401);

await app.close();
console.log("REST smoke tests passed");
