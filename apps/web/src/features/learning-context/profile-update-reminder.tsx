"use client";

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Card, Chip, Input, SegmentedControl } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import {
  LEARNER_STATUS_OPTIONS,
  evaluateProfileReminder,
  parseSubjectsList,
  type LearnerProfileContext,
  type LearnerStatus,
  type SkillLevel,
} from "@/features/learning-context/memory";
import { useLearningMemory } from "@/features/learning-context/use-learning-memory";
import { errorMessage } from "@/lib/api/errors";
import { qk, useDocuments, useGoals, useMe } from "@/lib/api/queries";
import { mutations } from "@/lib/mutations";

const COPY = {
  incomplete: { title: "What are you studying for?", body: "Add your exam, course or job, and new lessons and quizzes will be written for it.", action: "Add it" },
  inconsistent_activity: { title: "Is your study profile up to date?", body: "Your current goal isn't in it, and new lessons and quizzes are written from it.", action: "Review profile" },
  outdated: { title: "Is your study profile up to date?", body: "You last changed it over two weeks ago, and new lessons and quizzes are written from it.", action: "Review profile" },
};

const EDITING = { title: "Your study profile", body: "New lessons and quizzes are written from it.", action: "Review profile" };

export interface ProfileUpdateReminderProps {
  currentActivityTitle?: string | null;
}

export function ProfileUpdateReminder({
  currentActivityTitle = null,
}: ProfileUpdateReminderProps) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const goals = useGoals();
  const docs = useDocuments();
  const { memory, profileContext, updateProfileContext, dismissReminder } = useLearningMemory(me.data);

  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirtyKeys, setDirtyKeys] = useState<Set<keyof LearnerProfileContext>>(new Set());

  const [status, setStatus] = useState<LearnerStatus>(profileContext.status);
  const [examOrCert, setExamOrCert] = useState(profileContext.exam_or_certification);
  const [targetCompany, setTargetCompany] = useState(profileContext.target_company);
  const [roleOrApprenticeship, setRoleOrApprenticeship] = useState(profileContext.role_or_apprenticeship);
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(profileContext.skill_level || "beginner");
  const [learningGoals, setLearningGoals] = useState(profileContext.learning_goals);
  const [interestsText, setInterestsText] = useState(profileContext.preferred_subjects.join(", "));

  const evaluation = useMemo(
    () =>
      evaluateProfileReminder({
        profile: profileContext,
        reminderState: memory.reminderState,
        activeGoalTitles: (goals.data ?? []).map((g) => g.title),
        savedDocumentTitles: (docs.data ?? []).map((d) => d.title),
        frequentTopics: memory.frequentTopics,
        currentActivityTitle,
      }),
    [profileContext, memory.reminderState, memory.frequentTopics, goals.data, docs.data, currentActivityTitle],
  );

  if (!evaluation.shouldShow && !expanded) {
    return null;
  }

  // Saving clears the reason while the form is still open, so the form has a heading of its own.
  const copy = expanded || !evaluation.reason ? EDITING : COPY[evaluation.reason];

  function openEditor() {
    setStatus(profileContext.status);
    setExamOrCert(profileContext.exam_or_certification);
    setTargetCompany(profileContext.target_company);
    setRoleOrApprenticeship(profileContext.role_or_apprenticeship);
    setSkillLevel(profileContext.skill_level || (me.data?.learning_level as SkillLevel) || "beginner");
    setLearningGoals(profileContext.learning_goals);
    setInterestsText(profileContext.preferred_subjects.join(", "));
    setDirtyKeys(new Set());
    setExpanded(true);
  }

  function markDirty(key: keyof LearnerProfileContext) {
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    try {
      // Rule 5: Only update fields explicitly modified by the user.
      const explicitPatch: Partial<LearnerProfileContext> = {};
      if (dirtyKeys.has("status")) explicitPatch.status = status;
      if (dirtyKeys.has("exam_or_certification")) explicitPatch.exam_or_certification = examOrCert.trim();
      if (dirtyKeys.has("target_company")) explicitPatch.target_company = targetCompany.trim();
      if (dirtyKeys.has("role_or_apprenticeship")) explicitPatch.role_or_apprenticeship = roleOrApprenticeship.trim();
      if (dirtyKeys.has("skill_level")) explicitPatch.skill_level = skillLevel;
      if (dirtyKeys.has("learning_goals")) explicitPatch.learning_goals = learningGoals.trim();
      if (dirtyKeys.has("preferred_subjects")) {
        explicitPatch.preferred_subjects = parseSubjectsList(interestsText);
      }

      const updatedMem = updateProfileContext(explicitPatch);
      const mergedProfile = updatedMem.profile;

      if (me.data) {
        const classLabel = [
          mergedProfile.exam_or_certification,
          mergedProfile.target_company,
          mergedProfile.role_or_apprenticeship,
        ]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 80);

        await mutations.updateMe({
          ...(dirtyKeys.has("skill_level") ? { learning_level: mergedProfile.skill_level } : {}),
          ...(classLabel ? { class_label: classLabel } : {}),
          preferences: {
            ...(me.data.preferences ?? {}),
            learning_context: mergedProfile,
          },
        });
        qc.invalidateQueries({ queryKey: qk.me });
        qc.invalidateQueries({ queryKey: ["recommendations"] });
      }

      setExpanded(false);
      toast("Profile saved. Your notes, quizzes and progress are unchanged.");
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card surface="outlined" padding="sm" data-testid="profile-update-reminder">
      <div className="app-stack app-stack--sm">
        <div className="app-reminder__text">
          <h2 className="app-reminder__title">{copy.title}</h2>
          <p className="app-p app-muted" style={{ margin: 0 }}>{copy.body}</p>
        </div>
        {!expanded ? (
          <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Button size="sm" variant="secondary" onClick={openEditor}>
              {copy.action}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => dismissReminder(evaluation.activitySignature)}>
              Dismiss
            </Button>
          </div>
        ) : null}

        {expanded ? (
          <div className="app-stack" style={{ paddingTop: 4 }}>
            <p className="app-caption app-muted app-p">
              Your notes, quizzes, flashcards and progress stay as they are.
            </p>
            <div className="app-stack app-stack--sm">
              <span className="sp-field__label">Current status</span>
              <div className="sp-chips" role="group" aria-label="Current status">
                {LEARNER_STATUS_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value}
                    selected={status === opt.value}
                    onClick={() => {
                      setStatus(opt.value);
                      markDirty("status");
                    }}
                  >
                    {opt.label}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="app-stack app-stack--sm">
              <Input
                label="Exam or certification preparation"
                value={examOrCert}
                onChange={(e) => {
                  setExamOrCert(e.target.value);
                  markDirty("exam_or_certification");
                }}
                placeholder="e.g. IELTS, or semester exams"
                maxLength={160}
              />
            </div>

            <div className="app-stack app-stack--sm">
              <Input
                label="Target company or organisation"
                value={targetCompany}
                onChange={(e) => {
                  setTargetCompany(e.target.value);
                  markDirty("target_company");
                }}
                placeholder="e.g. a company you want to join"
                maxLength={160}
              />
            </div>

            <div className="app-stack app-stack--sm">
              <Input
                label="Training programme or apprenticeship"
                value={roleOrApprenticeship}
                onChange={(e) => {
                  setRoleOrApprenticeship(e.target.value);
                  markDirty("role_or_apprenticeship");
                }}
                placeholder="e.g. Data analyst, or trade apprentice"
                maxLength={160}
              />
            </div>

            <div className="app-stack app-stack--sm">
              <span className="sp-field__label">Skill level</span>
              <SegmentedControl
                label="Skill level"
                fullWidth
                value={skillLevel}
                onChange={(v) => {
                  setSkillLevel(v as SkillLevel);
                  markDirty("skill_level");
                }}
                options={[
                  { value: "beginner", label: "Beginner" },
                  { value: "intermediate", label: "Intermediate" },
                  { value: "advanced", label: "Advanced" },
                ]}
              />
            </div>

            <Input
              label="Learning goals"
              value={learningGoals}
              onChange={(e) => {
                setLearningGoals(e.target.value);
                markDirty("learning_goals");
              }}
              placeholder="e.g. Write small programs on my own"
              maxLength={400}
            />

            <div className="app-stack app-stack--sm">
              <Input
                label="Interests and preferred subjects"
                value={interestsText}
                onChange={(e) => {
                  setInterestsText(e.target.value);
                  markDirty("preferred_subjects");
                }}
                placeholder="e.g. Python, Statistics"
                hint="Separate topics with commas. These come first in your next steps."
                maxLength={300}
              />
            </div>

            <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
              <Button size="sm" loading={saving} onClick={handleSave}>
                Save profile
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setExpanded(false);
                  dismissReminder(evaluation.activitySignature);
                }}
              >
                Not now
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
