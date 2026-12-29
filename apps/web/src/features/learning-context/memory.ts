/**
 * Personalised Study Context, Persistent Learning Memory, and Smart Context Detection.
 *
 * 1. Stores learner profile context (status, exam/certification, target company, role/apprenticeship,
 *    learning goals, preferred subjects, skill level).
 * 2. Persists learning memory (preparation target, saved notes context, learning preferences,
 *    study progress, frequently selected topics, and generated content cache to avoid redundant API calls).
 * 3. Runs Smart Context Detection before generating material or showing topic suggestions.
 */

export type LearnerStatus = "student" | "learner" | "professional" | "employee";
export type SkillLevel = "beginner" | "intermediate" | "advanced";

export interface LearnerProfileContext {
  status: LearnerStatus;
  exam_or_certification: string;
  target_company: string;
  role_or_apprenticeship: string;
  learning_goals: string;
  preferred_subjects: string[];
  skill_level: SkillLevel;
  updated_at?: string;
}

export interface FrequentTopicEntry {
  title: string;
  count: number;
  lastSelectedAt: string;
}

export interface SavedNoteMemory {
  documentId: string;
  title: string;
  summary: string;
  keyTerms: string[];
  updatedAt: string;
}

export interface StudyProgressMemory {
  completedTopics: string[];
  weakConcepts: string[];
  lastActiveGoalTitle: string | null;
}

export interface CachedContentEntry<T = unknown> {
  signature: string;
  kind: "roadmap" | "lesson" | "quiz" | "flashcards" | "study_section";
  data: T;
  createdAt: string;
  hits: number;
}

export interface LearnerProfileHistoryEntry extends LearnerProfileContext {
  archivedAt: string;
}

export interface ProfileReminderState {
  dismissedAt: string | null;
  dismissedActivitySignature: string | null;
  lastReviewedAt: string | null;
}

export interface PersistentLearningMemory {
  profile: LearnerProfileContext;
  profileHistory: LearnerProfileHistoryEntry[];
  reminderState: ProfileReminderState;
  frequentTopics: FrequentTopicEntry[];
  savedNotes: SavedNoteMemory[];
  studyProgress: StudyProgressMemory;
  contentCache: Record<string, CachedContentEntry>;
  stats: {
    cacheHits: number;
    apiCallsSaved: number;
    generationsCount: number;
  };
}

export interface SmartContextInput {
  profile: LearnerProfileContext;
  activeGoalText?: string;
  fromDocumentTitle?: string | null;
  savedDocumentTitles?: string[];
  savedGoalTitles?: string[];
  frequentTopics?: FrequentTopicEntry[];
}

export interface SmartContextDetection {
  isStudent: boolean;
  isPreparingForExam: boolean;
  isEmployedForTraining: boolean;
  isPreparingForApprenticeship: boolean;
  hasSavedStudyData: boolean;
  domain: "apprenticeship_technical" | "exam_prep" | "professional_training" | "academic_student";
  contextBadge: string;
  goalPlaceholder: string;
  goalHint: string;
  recommendedTopics: string[];
  chipsLabel: string;
  contextPrompt: string;
}

export type ProfileReminderReason = "incomplete" | "outdated" | "inconsistent_activity" | null;

export interface ProfileReminderEvaluationInput {
  profile: LearnerProfileContext;
  reminderState?: ProfileReminderState;
  activeGoalTitles?: string[];
  savedDocumentTitles?: string[];
  frequentTopics?: FrequentTopicEntry[];
  currentActivityTitle?: string | null;
  nowMs?: number;
}

export interface ProfileReminderEvaluation {
  shouldShow: boolean;
  reason: ProfileReminderReason;
  message: string;
  activitySignature: string;
  suggestedFields: Partial<LearnerProfileContext>;
}

export const MEMORY_STORAGE_KEY = "studypilot-learning-memory-v1";

export const PROFILE_REMINDER_MESSAGE =
  "Your study profile helps us generate more relevant notes, quizzes, and recommendations. We've noticed your goals or learning activity may have changed. Would you like to review and update your profile details?";

export const REMINDER_STALE_DAYS = 14;
export const REMINDER_DISMISS_COOLDOWN_DAYS = 7;

/** Suggestions for someone we know nothing about yet: a spread of subjects, not one trade. */
const STARTER_TOPICS = [
  "Python for beginners",
  "Algebra basics",
  "English writing",
  "Statistics basics",
  "World history",
  "Personal finance",
];

/** The same for someone who only said they work. */
const WORK_TOPICS = [
  "Excel for work",
  "Business writing",
  "Presentation skills",
  "Project management basics",
  "SQL for beginners",
  "Data analysis basics",
];

export const LEARNER_STATUS_OPTIONS: { value: LearnerStatus; label: string }[] = [
  { value: "student", label: "Student" },
  { value: "learner", label: "Learner" },
  { value: "professional", label: "Professional" },
  { value: "employee", label: "Employee" },
];

export function defaultLearnerProfile(): LearnerProfileContext {
  return {
    status: "student",
    exam_or_certification: "",
    target_company: "",
    role_or_apprenticeship: "",
    learning_goals: "",
    preferred_subjects: [],
    skill_level: "beginner",
  };
}

export function defaultProfileReminderState(): ProfileReminderState {
  return {
    dismissedAt: null,
    dismissedActivitySignature: null,
    lastReviewedAt: null,
  };
}

export function defaultLearningMemory(): PersistentLearningMemory {
  return {
    profile: defaultLearnerProfile(),
    profileHistory: [],
    reminderState: defaultProfileReminderState(),
    frequentTopics: [],
    savedNotes: [],
    studyProgress: {
      completedTopics: [],
      weakConcepts: [],
      lastActiveGoalTitle: null,
    },
    contentCache: {},
    stats: {
      cacheHits: 0,
      apiCallsSaved: 0,
      generationsCount: 0,
    },
  };
}

export function parseSubjectsList(raw: string | string[] | undefined | null): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[,;\n]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.slice(0, 12);
}

/**
 * Infers initial profile fields from a document or goal title when the learner hasn't explicitly filled them yet.
 * For example, "Transmission of Motion And Power" or "Tata Steel Apprenticeship" pre-detects mechanical/apprenticeship context.
 */
export function inferContextFromTitle(title: string): Partial<LearnerProfileContext> {
  const clean = title.trim();
  if (!clean) return {};
  const lower = clean.toLowerCase();

  if (/tata\s*steel/i.test(clean)) {
    return {
      status: "employee",
      exam_or_certification: "Tata Steel Apprenticeship Exam",
      target_company: "Tata Steel",
      role_or_apprenticeship: "Trade / Technical Apprentice",
      preferred_subjects: ["Transmission of Motion and Power", "Workshop Technology", "Industrial Safety", "Applied Mechanics"],
    };
  }

  if (/transmission\s+of\s+motion|motion\s+and\s+power|gear\s+drive|belt\s+drive|pulley|clutch|coupling|fitter|turner|machinist|trade\s+apprentice/i.test(lower)) {
    return {
      exam_or_certification: "Tata Steel Apprenticeship Exam",
      target_company: "Tata Steel",
      role_or_apprenticeship: "Trade Apprentice (Mechanical / Fitter)",
      preferred_subjects: [
        "Transmission of Motion and Power",
        "Belt & Gear Drives",
        "Workshop Calculation & Science",
        "Industrial Safety & Metallurgy",
      ],
    };
  }

  return {};
}

/**
 * Smart Context Detection:
 * Before generating learning material or rendering suggestions, automatically checks:
 * - Is the user a student?
 * - Is the user preparing for an exam?
 * - Is the user employed and preparing for training?
 * - Is the user preparing for an apprenticeship?
 * - Does the user already have saved study data?
 */
export function detectSmartContext(input: SmartContextInput): SmartContextDetection {
  const {
    profile,
    activeGoalText = "",
    fromDocumentTitle = null,
    savedDocumentTitles = [],
    savedGoalTitles = [],
    frequentTopics = [],
  } = input;

  const combinedText = [
    profile.exam_or_certification,
    profile.target_company,
    profile.role_or_apprenticeship,
    profile.learning_goals,
    ...profile.preferred_subjects,
    activeGoalText,
    fromDocumentTitle ?? "",
    ...savedDocumentTitles,
    ...savedGoalTitles,
  ]
    .join(" ")
    .toLowerCase();

  const isStudent = profile.status === "student";
  const isEmployedForTraining =
    profile.status === "employee" ||
    profile.status === "professional" ||
    Boolean(profile.target_company.trim());

  const isPreparingForApprenticeship =
    Boolean(profile.role_or_apprenticeship.trim() && /apprentice|trainee|trade|technician|fitter|operator/i.test(profile.role_or_apprenticeship)) ||
    /apprentice|tata\s*steel|transmission\s+of\s+motion|motion\s+and\s+power|belt.*drive|gear.*drive|workshop\s+calculation|industrial\s+training|iti\b/i.test(
      combinedText,
    );

  const isPreparingForExam =
    Boolean(profile.exam_or_certification.trim()) ||
    isPreparingForApprenticeship ||
    /exam|test|certification|gate|jee|neet|board|ssc|railway|psu|assessment/i.test(combinedText);

  const hasSavedStudyData =
    Boolean(profile.exam_or_certification.trim()) ||
    Boolean(profile.target_company.trim()) ||
    Boolean(profile.role_or_apprenticeship.trim()) ||
    profile.preferred_subjects.length > 0 ||
    Boolean(fromDocumentTitle?.trim()) ||
    savedDocumentTitles.length > 0 ||
    savedGoalTitles.length > 0 ||
    frequentTopics.length > 0;

  let domain: SmartContextDetection["domain"] = "academic_student";
  if (isPreparingForApprenticeship) {
    domain = "apprenticeship_technical";
  } else if (isEmployedForTraining) {
    domain = "professional_training";
  } else if (isPreparingForExam) {
    domain = "exam_prep";
  }

  // Build context-aware topic chips instead of generic school topics.
  const candidateTopics: string[] = [];
  const pushTopic = (t: string | null | undefined) => {
    const clean = (t ?? "").trim();
    if (!clean || clean.length < 2) return;
    if (!candidateTopics.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      candidateTopics.push(clean);
    }
  };

  // 1. If building from an uploaded note or active mechanical/apprenticeship topic, put related subtopics first
  if (fromDocumentTitle) {
    pushTopic(fromDocumentTitle);
  }
  for (const subj of profile.preferred_subjects) {
    pushTopic(subj);
  }
  for (const ft of [...frequentTopics].sort((a, b) => b.count - a.count)) {
    pushTopic(ft.title);
  }
  for (const docTitle of savedDocumentTitles) {
    pushTopic(docTitle);
  }

  if (domain === "apprenticeship_technical" || /transmission\s+of\s+motion|motion\s+and\s+power|tata\s*steel/i.test(combinedText)) {
    const technicalTopics = [
      "Transmission of Motion and Power",
      "Belt & Gear Drives",
      "Chain Drives & Clutches",
      "Workshop Calculation & Science",
      "Applied Mechanics & Strength of Materials",
      "Industrial Safety & Steel Plant Operations",
    ];
    for (const t of technicalTopics) pushTopic(t);
  } else if (domain === "professional_training") {
    const role = profile.role_or_apprenticeship.trim();
    const company = profile.target_company.trim();
    // Industry topics need a role or company to go on. "Professional" alone could be any job.
    const trainingTopics =
      role || company
        ? [
            role ? `${role} Core Skills` : "Industrial Operations & Safety",
            company ? `${company} Technical Standards` : "Workplace Systems & Quality",
            "Preventive Maintenance & Troubleshooting",
            "Technical Documentation & Reporting",
            "Process Efficiency & Safety Compliance",
            "Applied Problem Solving",
          ]
        : WORK_TOPICS;
    for (const t of trainingTopics) pushTopic(t);
  } else if (domain === "exam_prep") {
    const examName = profile.exam_or_certification.trim() || "Target Exam";
    const examTopics = [
      `${examName} Core Syllabus`,
      `${examName} High-Weightage Concepts`,
      `${examName} Numerical & Applied Problems`,
      `${examName} Previous Year Patterns`,
      "Formula & Concept Revision",
      "Timed Mock Practice",
    ];
    for (const t of examTopics) pushTopic(t);
  } else {
    for (const t of STARTER_TOPICS) pushTopic(t);
  }

  const recommendedTopics = candidateTopics.slice(0, 6);

  // Build context badge, hint, placeholder, and chips label
  const targetParts = [
    profile.exam_or_certification.trim(),
    profile.target_company.trim(),
    profile.role_or_apprenticeship.trim(),
  ].filter(Boolean);

  const contextBadge =
    targetParts.length > 0
      ? targetParts.join(" · ")
      : isPreparingForApprenticeship
        ? "Apprenticeship & Technical Exam Prep"
        : isEmployedForTraining
          ? "Company & Role Training"
          : isPreparingForExam
            ? "Exam Preparation"
            : ""; // nothing known yet, so there is nothing to say the plan is tailored to

  const goalPlaceholder = isPreparingForApprenticeship
    ? "e.g. Transmission of Motion and Power for Tata Steel Apprenticeship Exam"
    : profile.exam_or_certification
      ? `e.g. Core topics for ${profile.exam_or_certification}`
      : "e.g. Python for beginners";

  const goalHint =
    targetParts.length > 0
      ? `Personalised for ${targetParts.join(" · ")} — used automatically across notes, quizzes and plans`
      : fromDocumentTitle
        ? `Grounded in your uploaded note “${fromDocumentTitle}” and your preparation profile`
        : isPreparingForApprenticeship
          ? "Tailored to your apprenticeship exam, target company and technical subjects"
          : hasSavedStudyData
            ? "Matched to your preparation profile, exam target and saved study memory"
            : "A topic, an exam or a skill. Use your own words.";

  const chipsLabel =
    targetParts.length > 0
      ? `Recommended for ${profile.exam_or_certification || profile.target_company || "your target"}`
      : fromDocumentTitle
        ? "Topics related to your uploaded notes"
        : frequentTopics.length > 0
          ? "From your learning memory & preferred topics"
          : hasSavedStudyData
            ? "Recommended topics for your profile"
            : "Or start from one of these";

  // Build structured prompt context injected into all AI/content generation calls
  const statusLabel = LEARNER_STATUS_OPTIONS.find((o) => o.value === profile.status)?.label ?? "Learner";
  const promptLines: string[] = [
    `Learner Status: ${statusLabel}`,
    `Skill Level: ${profile.skill_level}`,
  ];
  if (profile.exam_or_certification.trim()) {
    promptLines.push(`Target Exam / Certification: ${profile.exam_or_certification.trim()}`);
  } else if (isPreparingForApprenticeship) {
    promptLines.push("Target Exam / Certification: Tata Steel Apprenticeship / Technical Trade Exam");
  }
  if (profile.target_company.trim()) {
    promptLines.push(`Target Company / Organization: ${profile.target_company.trim()}`);
  }
  if (profile.role_or_apprenticeship.trim()) {
    promptLines.push(`Target Role / Apprenticeship Type: ${profile.role_or_apprenticeship.trim()}`);
  }
  if (profile.learning_goals.trim()) {
    promptLines.push(`Specific Learning Goals: ${profile.learning_goals.trim()}`);
  }
  if (profile.preferred_subjects.length > 0) {
    promptLines.push(`Preferred Subjects / Topics: ${profile.preferred_subjects.join(", ")}`);
  }

  return {
    isStudent,
    isPreparingForExam,
    isEmployedForTraining,
    isPreparingForApprenticeship,
    hasSavedStudyData,
    domain,
    contextBadge,
    goalPlaceholder,
    goalHint,
    recommendedTopics,
    chipsLabel,
    contextPrompt: promptLines.join(" | "),
  };
}

/**
 * Computes a deterministic cache signature for a generation request so identical context + topic requests
 * reuse existing generated material from persistent memory instead of making redundant API calls.
 */
export function buildContentSignature(
  kind: CachedContentEntry["kind"],
  identifier: string,
  profile: LearnerProfileContext,
  extra = "",
): string {
  const profileKey = [
    profile.status,
    profile.exam_or_certification.trim().toLowerCase(),
    profile.target_company.trim().toLowerCase(),
    profile.role_or_apprenticeship.trim().toLowerCase(),
    profile.skill_level,
  ].join(":");
  return `${kind}::${identifier.trim().toLowerCase()}::${extra.trim().toLowerCase()}::${profileKey}`;
}

export function recordFrequentTopic(
  list: FrequentTopicEntry[],
  title: string,
  nowIso = new Date().toISOString(),
): FrequentTopicEntry[] {
  const clean = title.trim();
  if (!clean) return list;
  const copy = [...list];
  const idx = copy.findIndex((x) => x.title.toLowerCase() === clean.toLowerCase());
  if (idx >= 0) {
    copy[idx] = {
      ...copy[idx],
      title: clean,
      count: copy[idx].count + 1,
      lastSelectedAt: nowIso,
    };
  } else {
    copy.unshift({ title: clean, count: 1, lastSelectedAt: nowIso });
  }
  return copy.sort((a, b) => b.count - a.count || b.lastSelectedAt.localeCompare(a.lastSelectedAt)).slice(0, 15);
}

function significantTokens(text: string): string[] {
  const stopWords = new Set([
    "the", "and", "for", "with", "from", "into", "your", "study", "plan", "notes", "exam", "prep", "preparation", "course", "test", "level", "basic", "basics", "core", "general",
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
}

/**
 * Evaluates whether to show a friendly, non-blocking profile update reminder.
 * Never modifies or resets any data; purely inspects whether the profile is incomplete,
 * outdated, or inconsistent with current learning activity.
 */
export function evaluateProfileReminder(input: ProfileReminderEvaluationInput): ProfileReminderEvaluation {
  const {
    profile,
    reminderState = defaultProfileReminderState(),
    activeGoalTitles = [],
    savedDocumentTitles = [],
    frequentTopics = [],
    currentActivityTitle = null,
    nowMs = Date.now(),
  } = input;

  const activityItems = [
    currentActivityTitle?.trim() ?? "",
    ...activeGoalTitles.map((t) => t.trim()),
    ...savedDocumentTitles.map((t) => t.trim()),
    ...frequentTopics.slice(0, 3).map((f) => f.title.trim()),
  ].filter(Boolean);

  const activitySignature = activityItems
    .map((s) => s.toLowerCase())
    .slice(0, 6)
    .join("|") || "none";

  // Infer suggested fields from current activity without ever auto-overwriting the profile
  let suggestedFields: Partial<LearnerProfileContext> = {};
  for (const title of activityItems) {
    const inferred = inferContextFromTitle(title);
    if (Object.keys(inferred).length > 0) {
      suggestedFields = { ...inferred, ...suggestedFields };
      break;
    }
  }

  const hasActivity = activityItems.length > 0;
  let reason: ProfileReminderReason = null;

  // 1. Check if current activity is inconsistent with stored profile
  const profileConfigured = hasConfiguredProfileContext(profile);
  if (hasActivity) {
    const inferredExam = suggestedFields.exam_or_certification?.trim().toLowerCase();
    const currentExam = profile.exam_or_certification.trim().toLowerCase();
    const inferredCompany = suggestedFields.target_company?.trim().toLowerCase();
    const currentCompany = profile.target_company.trim().toLowerCase();

    const inferredMatchesProfile =
      Boolean(inferredExam && currentExam && inferredExam === currentExam) ||
      Boolean(inferredCompany && currentCompany && inferredCompany === currentCompany);

    if (
      (inferredExam && currentExam && inferredExam !== currentExam) ||
      (inferredCompany && currentCompany && inferredCompany !== currentCompany)
    ) {
      reason = "inconsistent_activity";
    } else if (profileConfigured && !inferredMatchesProfile) {
      const profileCorpus = [
        profile.exam_or_certification,
        profile.target_company,
        profile.role_or_apprenticeship,
        profile.learning_goals,
        ...profile.preferred_subjects,
      ].join(" ");
      const profileTokens = new Set(significantTokens(profileCorpus));
      const primaryActivity = (currentActivityTitle || activeGoalTitles[0] || "").trim();
      const activityTokens = significantTokens(primaryActivity);
      if (profileTokens.size > 0 && activityTokens.length > 0) {
        const hasOverlap = activityTokens.some((tok) => profileTokens.has(tok));
        if (!hasOverlap) {
          reason = "inconsistent_activity";
        }
      }
    } else if (!profileConfigured && (inferredExam || inferredCompany)) {
      // Activity clearly points to a specific exam/company, but the profile hasn't recorded it yet
      reason = "inconsistent_activity";
    }
  }

  // 2. Check if profile is outdated (older than REMINDER_STALE_DAYS)
  if (!reason && profileConfigured) {
    const refIso = reminderState.lastReviewedAt || profile.updated_at;
    if (refIso) {
      const refMs = Date.parse(refIso);
      if (!Number.isNaN(refMs) && nowMs - refMs >= REMINDER_STALE_DAYS * 86400000) {
        reason = "outdated";
      }
    }
  }

  // 3. Check if profile is incomplete while user has active learning activity
  if (!reason && hasActivity) {
    const filledCount = [
      profile.exam_or_certification.trim(),
      profile.target_company.trim(),
      profile.role_or_apprenticeship.trim(),
      profile.learning_goals.trim(),
      profile.preferred_subjects.length > 0 ? "subjects" : "",
    ].filter(Boolean).length;
    if (filledCount < 2) {
      reason = "incomplete";
    }
  }

  if (!reason) {
    return {
      shouldShow: false,
      reason: null,
      message: PROFILE_REMINDER_MESSAGE,
      activitySignature,
      suggestedFields,
    };
  }

  // Respect user dismissal cooldown unless activity changed after dismissal
  if (reminderState.dismissedAt) {
    const dismissedMs = Date.parse(reminderState.dismissedAt);
    const withinCooldown =
      !Number.isNaN(dismissedMs) && nowMs - dismissedMs < REMINDER_DISMISS_COOLDOWN_DAYS * 86400000;
    if (withinCooldown && reminderState.dismissedActivitySignature === activitySignature) {
      return {
        shouldShow: false,
        reason,
        message: PROFILE_REMINDER_MESSAGE,
        activitySignature,
        suggestedFields,
      };
    }
  }

  return {
    shouldShow: true,
    reason,
    message: PROFILE_REMINDER_MESSAGE,
    activitySignature,
    suggestedFields,
  };
}

/**
 * Pure helper that applies ONLY the fields explicitly modified by the user (Rule 5),
 * archives the previous profile in `profileHistory` when career/exam targets change (Rule 4 & 7),
 * and preserves all notes, progress, frequent topics, and cached content (Rule 2, 3, 4).
 */
export function applyExplicitProfileUpdate(
  memory: PersistentLearningMemory,
  explicitPatch: Partial<LearnerProfileContext>,
  nowIso = new Date().toISOString(),
): PersistentLearningMemory {
  const prev = memory.profile;
  const nextProfile: LearnerProfileContext = { ...prev };

  if (explicitPatch.status !== undefined) nextProfile.status = explicitPatch.status;
  if (explicitPatch.exam_or_certification !== undefined) {
    nextProfile.exam_or_certification = explicitPatch.exam_or_certification;
  }
  if (explicitPatch.target_company !== undefined) {
    nextProfile.target_company = explicitPatch.target_company;
  }
  if (explicitPatch.role_or_apprenticeship !== undefined) {
    nextProfile.role_or_apprenticeship = explicitPatch.role_or_apprenticeship;
  }
  if (explicitPatch.learning_goals !== undefined) {
    nextProfile.learning_goals = explicitPatch.learning_goals;
  }
  if (explicitPatch.preferred_subjects !== undefined) {
    nextProfile.preferred_subjects = explicitPatch.preferred_subjects;
  }
  if (explicitPatch.skill_level !== undefined) {
    nextProfile.skill_level = explicitPatch.skill_level;
  }
  nextProfile.updated_at = nowIso;

  // Check if exam target or career goal changed from a previously configured target
  const targetChanged =
    hasConfiguredProfileContext(prev) &&
    ((explicitPatch.exam_or_certification !== undefined &&
      explicitPatch.exam_or_certification.trim() !== prev.exam_or_certification.trim()) ||
      (explicitPatch.target_company !== undefined &&
        explicitPatch.target_company.trim() !== prev.target_company.trim()) ||
      (explicitPatch.role_or_apprenticeship !== undefined &&
        explicitPatch.role_or_apprenticeship.trim() !== prev.role_or_apprenticeship.trim()) ||
      (explicitPatch.learning_goals !== undefined &&
        explicitPatch.learning_goals.trim() !== prev.learning_goals.trim()));

  const nextHistory = targetChanged
    ? [{ ...prev, archivedAt: nowIso }, ...(memory.profileHistory ?? [])].slice(0, 20)
    : [...(memory.profileHistory ?? [])];

  return {
    ...memory,
    profile: nextProfile,
    profileHistory: nextHistory,
    reminderState: {
      ...(memory.reminderState ?? defaultProfileReminderState()),
      lastReviewedAt: nowIso,
      dismissedAt: null,
      dismissedActivitySignature: null,
    },
    // Explicitly preserve all historical progress, notes, frequent topics, and cached content
    frequentTopics: memory.frequentTopics,
    savedNotes: memory.savedNotes,
    studyProgress: memory.studyProgress,
    contentCache: memory.contentCache,
    stats: memory.stats,
  };
}

export function dismissProfileReminder(
  memory: PersistentLearningMemory,
  activitySignature: string,
  nowIso = new Date().toISOString(),
): PersistentLearningMemory {
  return {
    ...memory,
    reminderState: {
      ...(memory.reminderState ?? defaultProfileReminderState()),
      dismissedAt: nowIso,
      dismissedActivitySignature: activitySignature,
    },
  };
}

/**
 * Rule 8: Any profile reset must be a separate, explicit user action with clear confirmation.
 * When confirmed === true, archives the current profile in `profileHistory`, resets ONLY the
 * study profile fields, and keeps all notes, quizzes, flashcards, progress, and history intact.
 */
export function explicitResetProfileFields(
  memory: PersistentLearningMemory,
  confirmed: boolean,
  nowIso = new Date().toISOString(),
): PersistentLearningMemory {
  if (!confirmed) return memory;
  const prev = memory.profile;
  const nextHistory = hasConfiguredProfileContext(prev)
    ? [{ ...prev, archivedAt: nowIso }, ...(memory.profileHistory ?? [])].slice(0, 20)
    : [...(memory.profileHistory ?? [])];

  return {
    ...memory,
    profile: {
      ...defaultLearnerProfile(),
      updated_at: nowIso,
    },
    profileHistory: nextHistory,
    reminderState: {
      ...(memory.reminderState ?? defaultProfileReminderState()),
      lastReviewedAt: nowIso,
    },
    // Never delete learning progress, notes, frequent topics, or cached study data
    frequentTopics: memory.frequentTopics,
    savedNotes: memory.savedNotes,
    studyProgress: memory.studyProgress,
    contentCache: memory.contentCache,
    stats: memory.stats,
  };
}

// ----------------------------------------------------------------Browser Storage Helpers
let inMemoryFallback: PersistentLearningMemory | null = null;
let owner: string | null = null;

const storageKey = (userId: string) => `${MEMORY_STORAGE_KEY}:${userId}`;

/**
 * Says whose learning memory this browser should use. Each account has its own, so on a shared device the next learner
 * never gets the last one's profile, suggestions or saved lessons. Call it as soon as the session is known, before
 * anything reads the memory; nothing is read or stored while nobody is signed in.
 *
 * Memory from before accounts were kept apart goes to whoever is still signed in when this version first loads. If
 * nobody is, there is no telling whose it was, so it is dropped (the study profile itself is also saved on the server).
 */
export function setMemoryOwner(userId: string | null): void {
  const changed = owner !== userId;
  owner = userId;
  if (changed) inMemoryFallback = null;
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    const shared = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (shared !== null) {
      localStorage.removeItem(MEMORY_STORAGE_KEY);
      if (userId && localStorage.getItem(storageKey(userId)) === null) localStorage.setItem(storageKey(userId), shared);
    }
  } catch {
    // storage unavailable or full
  }
  if (changed) window.dispatchEvent(new CustomEvent("studypilot:memory-updated"));
}

/** Removes the signed-in account's memory from this device, when the account itself is deleted. */
export function forgetLearningMemory(): void {
  inMemoryFallback = null;
  if (!owner || typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(storageKey(owner));
  } catch {
    // storage unavailable
  }
  window.dispatchEvent(new CustomEvent("studypilot:memory-updated"));
}

export function loadLearningMemory(): PersistentLearningMemory {
  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    return inMemoryFallback ?? defaultLearningMemory();
  }
  if (!owner) return defaultLearningMemory();
  try {
    const raw = localStorage.getItem(storageKey(owner));
    if (!raw) return defaultLearningMemory();
    const parsed = JSON.parse(raw) as Partial<PersistentLearningMemory>;
    return {
      profile: { ...defaultLearnerProfile(), ...(parsed.profile ?? {}) },
      profileHistory: Array.isArray(parsed.profileHistory) ? parsed.profileHistory : [],
      reminderState: {
        ...defaultProfileReminderState(),
        ...(parsed.reminderState ?? {}),
      },
      frequentTopics: Array.isArray(parsed.frequentTopics) ? parsed.frequentTopics : [],
      savedNotes: Array.isArray(parsed.savedNotes) ? parsed.savedNotes : [],
      studyProgress: {
        completedTopics: parsed.studyProgress?.completedTopics ?? [],
        weakConcepts: parsed.studyProgress?.weakConcepts ?? [],
        lastActiveGoalTitle: parsed.studyProgress?.lastActiveGoalTitle ?? null,
      },
      contentCache: parsed.contentCache && typeof parsed.contentCache === "object" ? parsed.contentCache : {},
      stats: {
        cacheHits: parsed.stats?.cacheHits ?? 0,
        apiCallsSaved: parsed.stats?.apiCallsSaved ?? 0,
        generationsCount: parsed.stats?.generationsCount ?? 0,
      },
    };
  } catch {
    return defaultLearningMemory();
  }
}

export function saveLearningMemory(memory: PersistentLearningMemory): PersistentLearningMemory {
  inMemoryFallback = memory;
  if (owner && typeof window !== "undefined" && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(storageKey(owner), JSON.stringify(memory));
      window.dispatchEvent(new CustomEvent("studypilot:memory-updated"));
    } catch {
      // ignore storage quota errors
    }
  }
  return memory;
}

export function updateLearnerProfileMemory(patch: Partial<LearnerProfileContext>): PersistentLearningMemory {
  const mem = loadLearningMemory();
  const next = applyExplicitProfileUpdate(mem, patch);
  return saveLearningMemory(next);
}

export function dismissProfileReminderMemory(activitySignature: string): PersistentLearningMemory {
  const mem = loadLearningMemory();
  const next = dismissProfileReminder(mem, activitySignature);
  return saveLearningMemory(next);
}

export function resetProfileFieldsMemory(confirmed: boolean): PersistentLearningMemory {
  const mem = loadLearningMemory();
  const next = explicitResetProfileFields(mem, confirmed);
  return saveLearningMemory(next);
}

export function trackTopicSelection(title: string): PersistentLearningMemory {
  const mem = loadLearningMemory();
  mem.frequentTopics = recordFrequentTopic(mem.frequentTopics, title);
  return saveLearningMemory(mem);
}

export function saveNoteToMemory(note: Omit<SavedNoteMemory, "updatedAt">): PersistentLearningMemory {
  const mem = loadLearningMemory();
  const entry: SavedNoteMemory = { ...note, updatedAt: new Date().toISOString() };
  const existingIdx = mem.savedNotes.findIndex((n) => n.documentId === note.documentId);
  if (existingIdx >= 0) {
    mem.savedNotes[existingIdx] = entry;
  } else {
    mem.savedNotes.unshift(entry);
  }
  mem.savedNotes = mem.savedNotes.slice(0, 30);
  return saveLearningMemory(mem);
}

export function getCachedFromMemory<T>(signature: string): T | null {
  const mem = loadLearningMemory();
  const hit = mem.contentCache[signature];
  if (!hit) return null;
  hit.hits += 1;
  mem.stats.cacheHits += 1;
  mem.stats.apiCallsSaved += 1;
  saveLearningMemory(mem);
  return hit.data as T;
}

export function putCachedInMemory<T>(
  kind: CachedContentEntry["kind"],
  signature: string,
  data: T,
): T {
  const mem = loadLearningMemory();
  mem.contentCache[signature] = {
    signature,
    kind,
    data,
    createdAt: new Date().toISOString(),
    hits: 0,
  };
  mem.stats.generationsCount += 1;
  saveLearningMemory(mem);
  return data;
}

export function hasConfiguredProfileContext(profile: LearnerProfileContext): boolean {
  return Boolean(
    profile.exam_or_certification.trim() ||
      profile.target_company.trim() ||
      profile.role_or_apprenticeship.trim() ||
      profile.preferred_subjects.length > 0 ||
      profile.learning_goals.trim(),
  );
}
