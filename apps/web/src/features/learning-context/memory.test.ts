import { test } from "vitest";
import assert from "node:assert/strict";
import {
  PROFILE_REMINDER_MESSAGE,
  applyExplicitProfileUpdate,
  buildContentSignature,
  defaultLearnerProfile,
  defaultLearningMemory,
  detectSmartContext,
  dismissProfileReminder,
  evaluateProfileReminder,
  explicitResetProfileFields,
  parseSubjectsList,
  recordFrequentTopic,
} from "./memory";

test("suggestions and AI context use the exam, company and role the learner named", () => {
  const ctx = detectSmartContext({
    profile: {
      ...defaultLearnerProfile(),
      status: "employee",
      exam_or_certification: "NCLEX",
      target_company: "City Hospital",
      role_or_apprenticeship: "Nurse",
      preferred_subjects: ["Pharmacology"],
    },
    fromDocumentTitle: "Ward notes",
  });
  assert.equal(ctx.hasSavedStudyData, true);
  assert.equal(ctx.contextBadge, "NCLEX · City Hospital · Nurse");
  assert.deepEqual(ctx.recommendedTopics.slice(0, 3), ["Ward notes", "Pharmacology", "NCLEX Core Syllabus"]);
  assert.ok(ctx.goalHint.includes("NCLEX"));
  assert.ok(ctx.contextPrompt.includes("Target Exam / Certification: NCLEX"));
});

test("titles from any stream never make up an exam, company or role", () => {
  for (const title of [
    "Coupling in software design", "Transmission of Motion and Power", "Software testing", "Logic gates",
    "Board games design", "Contract law", "Clinical anatomy", "Financial accounting", "Fashion design", "Agronomy",
  ]) {
    const ctx = detectSmartContext({
      profile: defaultLearnerProfile(), fromDocumentTitle: title, savedDocumentTitles: [title], savedGoalTitles: [title],
    });
    assert.equal(ctx.contextBadge, "", title);
    assert.doesNotMatch(ctx.contextPrompt, /target/i, title);
    assert.doesNotMatch(ctx.recommendedTopics.slice(1).join(" "), /tata|apprentice|workshop|industrial|exam|motion/i, title);
  }
});

test("someone who named an exam gets six suggestions for that exam, with no maths assumed", () => {
  const { recommendedTopics } = detectSmartContext({ profile: { ...defaultLearnerProfile(), exam_or_certification: "CLAT" } });
  assert.equal(recommendedTopics.length, 6);
  for (const t of recommendedTopics) assert.match(t, /^CLAT /);
  assert.doesNotMatch(recommendedTopics.join(" "), /numerical|formula/i);
});

test("a brand-new learner gets general suggestions, with no trade, company or exam assumed", () => {
  const ctx = detectSmartContext({ profile: defaultLearnerProfile() });
  assert.equal(ctx.hasSavedStudyData, false);
  assert.equal(ctx.recommendedTopics.length, 6);
  assert.equal(ctx.contextBadge, "");
  const shown = [ctx.goalPlaceholder, ctx.goalHint, ctx.chipsLabel, ...ctx.recommendedTopics].join(" ");
  assert.doesNotMatch(shown, /tata|transmission|apprentice|engineering|industrial|your profile/i);
});

test("someone who only says they work gets general work skills until they name a role or company", () => {
  const profile = { ...defaultLearnerProfile(), status: "professional" as const };
  assert.doesNotMatch(detectSmartContext({ profile }).recommendedTopics.join(" "), /industrial|maintenance|safety/i);
  const withRole = detectSmartContext({ profile: { ...profile, role_or_apprenticeship: "Nurse" } });
  assert.ok(withRole.recommendedTopics.includes("Nurse Core Skills"));
  assert.doesNotMatch(withRole.recommendedTopics.join(" "), /industrial|maintenance|safety/i);
});

test("buildContentSignature produces identical signatures for same profile+topic and distinct signatures when target changes", () => {
  const p1 = {
    ...defaultLearnerProfile(),
    exam_or_certification: "Tata Steel Apprenticeship Exam",
    target_company: "Tata Steel",
  };
  const p2 = {
    ...defaultLearnerProfile(),
    exam_or_certification: "CBSE Class 10",
    target_company: "",
  };

  const sig1a = buildContentSignature("lesson", "topic-123", p1, "standard");
  const sig1b = buildContentSignature("lesson", "topic-123", p1, "standard");
  const sig2 = buildContentSignature("lesson", "topic-123", p2, "standard");

  assert.equal(sig1a, sig1b);
  assert.notEqual(sig1a, sig2);
});

test("recordFrequentTopic increments frequency and orders most frequent topics first", () => {
  let list = recordFrequentTopic([], "Belt & Gear Drives", "2026-12-08T01:00:00Z");
  list = recordFrequentTopic(list, "Transmission of Motion and Power", "2026-12-08T02:00:00Z");
  list = recordFrequentTopic(list, "Transmission of Motion and Power", "2026-12-08T03:00:00Z");

  assert.equal(list[0].title, "Transmission of Motion and Power");
  assert.equal(list[0].count, 2);
  assert.equal(list[1].title, "Belt & Gear Drives");
  assert.equal(list[1].count, 1);
});

test("parseSubjectsList deduplicates and trims comma-separated subjects", () => {
  const subjects = parseSubjectsList("Transmission of Motion, Gear Drives, transmission of motion,  Industrial Safety ");
  assert.deepEqual(subjects, ["Transmission of Motion", "Gear Drives", "Industrial Safety"]);
});

test("evaluateProfileReminder detects incomplete, inconsistent, and outdated profiles and respects dismissal", () => {
  // 1. Inconsistent activity (profile has CBSE Class 10, but user is studying Transmission of Motion And Power)
  const inconsistent = evaluateProfileReminder({
    profile: {
      ...defaultLearnerProfile(),
      exam_or_certification: "CBSE Class 10",
      preferred_subjects: ["English Grammar", "History"],
    },
    currentActivityTitle: "Transmission of Motion And Power",
  });
  assert.equal(inconsistent.shouldShow, true);
  assert.equal(inconsistent.reason, "inconsistent_activity");
  assert.equal(inconsistent.message, PROFILE_REMINDER_MESSAGE);

  // 2. Dismissing suppresses reminder during cooldown for the same activity
  const memAfterDismiss = dismissProfileReminder(
    defaultLearningMemory(),
    inconsistent.activitySignature,
    "2026-12-08T10:00:00Z",
  );
  const afterDismiss = evaluateProfileReminder({
    profile: {
      ...defaultLearnerProfile(),
      exam_or_certification: "CBSE Class 10",
      preferred_subjects: ["English Grammar", "History"],
    },
    reminderState: memAfterDismiss.reminderState,
    currentActivityTitle: "Transmission of Motion And Power",
    nowMs: Date.parse("2026-12-09T10:00:00Z"),
  });
  assert.equal(afterDismiss.shouldShow, false);

  // 3. Outdated profile (last updated 20 days ago) triggers reminder periodically
  const outdated = evaluateProfileReminder({
    profile: {
      ...defaultLearnerProfile(),
      exam_or_certification: "NEET",
      preferred_subjects: ["Human anatomy"],
      updated_at: "2026-11-10T10:00:00Z",
    },
    activeGoalTitles: ["Anatomy revision"],
    nowMs: Date.parse("2026-12-08T10:00:00Z"),
  });
  assert.equal(outdated.shouldShow, true);
  assert.equal(outdated.reason, "outdated");
});

test("applyExplicitProfileUpdate only modifies explicit fields, archives previous target, and preserves all learning data", () => {
  let mem = defaultLearningMemory();
  mem.profile = {
    status: "student",
    exam_or_certification: "GATE Mechanical",
    target_company: "NTPC",
    role_or_apprenticeship: "Graduate Trainee",
    learning_goals: "Master thermodynamics",
    preferred_subjects: ["Thermodynamics", "Fluid Mechanics"],
    skill_level: "intermediate",
    updated_at: "2026-12-01T00:00:00Z",
  };
  mem.savedNotes = [
    {
      documentId: "doc-1",
      title: "Transmission of Motion And Power",
      summary: "Belt and gear drives",
      keyTerms: ["Module", "Slip"],
      updatedAt: "2026-12-05T00:00:00Z",
    },
  ];
  mem.studyProgress = {
    completedTopics: ["topic-1", "topic-2"],
    weakConcepts: ["Creep"],
    lastActiveGoalTitle: "Mechanical Engineering",
  };

  // Modify ONLY target_company and exam_or_certification
  mem = applyExplicitProfileUpdate(
    mem,
    {
      exam_or_certification: "Tata Steel Apprenticeship Exam",
      target_company: "Tata Steel",
    },
    "2026-12-08T10:00:00Z",
  );

  // Modified fields updated
  assert.equal(mem.profile.exam_or_certification, "Tata Steel Apprenticeship Exam");
  assert.equal(mem.profile.target_company, "Tata Steel");
  // Untouched fields preserved (Rule 5)
  assert.equal(mem.profile.learning_goals, "Master thermodynamics");
  assert.equal(mem.profile.skill_level, "intermediate");
  assert.deepEqual(mem.profile.preferred_subjects, ["Thermodynamics", "Fluid Mechanics"]);
  // Previous target archived in profileHistory (Rule 4 & 7)
  assert.equal(mem.profileHistory.length, 1);
  assert.equal(mem.profileHistory[0].exam_or_certification, "GATE Mechanical");
  assert.equal(mem.profileHistory[0].target_company, "NTPC");
  // All notes and progress preserved (Rule 2, 3, 4)
  assert.equal(mem.savedNotes.length, 1);
  assert.deepEqual(mem.studyProgress.completedTopics, ["topic-1", "topic-2"]);
});

test("explicitResetProfileFields requires explicit confirmation and preserves all notes and progress", () => {
  const mem = defaultLearningMemory();
  mem.profile = {
    ...defaultLearnerProfile(),
    exam_or_certification: "Tata Steel Apprenticeship Exam",
    target_company: "Tata Steel",
  };
  mem.savedNotes = [
    {
      documentId: "doc-motion-power",
      title: "Transmission of Motion And Power",
      summary: "Saved study notes",
      keyTerms: ["Velocity ratio"],
      updatedAt: "2026-12-08T00:00:00Z",
    },
  ];
  mem.studyProgress.completedTopics = ["topic-belt-drives"];

  // Unconfirmed reset does nothing (Rule 8)
  const unconfirmed = explicitResetProfileFields(mem, false);
  assert.equal(unconfirmed.profile.exam_or_certification, "Tata Steel Apprenticeship Exam");

  // Confirmed reset clears only profile fields, archives old profile, and preserves notes + progress
  const confirmed = explicitResetProfileFields(mem, true, "2026-12-08T11:00:00Z");
  assert.equal(confirmed.profile.exam_or_certification, "");
  assert.equal(confirmed.profile.target_company, "");
  assert.equal(confirmed.profileHistory.length, 1);
  assert.equal(confirmed.profileHistory[0].exam_or_certification, "Tata Steel Apprenticeship Exam");
  assert.equal(confirmed.savedNotes.length, 1);
  assert.deepEqual(confirmed.studyProgress.completedTopics, ["topic-belt-drives"]);
});
