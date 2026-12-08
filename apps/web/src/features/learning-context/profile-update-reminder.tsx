"use client";

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Card, Chip, Input, NoticeBanner, SegmentedControl } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import {
  LEARNER_STATUS_OPTIONS,
  PROFILE_REMINDER_MESSAGE,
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

export interface ProfileUpdateReminderProps {
  currentActivityTitle?: string | null;
  onProfileUpdated?: (updated: LearnerProfileContext) => void;
}

export function ProfileUpdateReminder({
  currentActivityTitle = null,
  onProfileUpdated,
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

  function applySuggested() {
    const s = evaluation.suggestedFields;
    const nextDirty = new Set(dirtyKeys);
    if (s.status) {
      setStatus(s.status);
      nextDirty.add("status");
    }
    if (s.exam_or_certification) {
      setExamOrCert(s.exam_or_certification);
      nextDirty.add("exam_or_certification");
    }
    if (s.target_company) {
      setTargetCompany(s.target_company);
      nextDirty.add("target_company");
    }
    if (s.role_or_apprenticeship) {
      setRoleOrApprenticeship(s.role_or_apprenticeship);
      nextDirty.add("role_or_apprenticeship");
    }
    if (s.preferred_subjects?.length) {
      setInterestsText(s.preferred_subjects.join(", "));
      nextDirty.add("preferred_subjects");
    }
    setDirtyKeys(nextDirty);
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
      onProfileUpdated?.(mergedProfile);
      toast("Profile updated — your study history, notes, quizzes, and progress are preserved");
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  const hasSuggestions = Boolean(
    evaluation.suggestedFields.exam_or_certification ||
      evaluation.suggestedFields.target_company ||
      evaluation.suggestedFields.role_or_apprenticeship,
  );

  return (
    <Card surface="outlined" padding="sm" data-testid="profile-update-reminder">
      <div className="app-stack app-stack--sm" style={{ minWidth: 0 }}>
        <NoticeBanner tone="info" title="Review your study profile" icon="sparkles">
          <div className="app-stack app-stack--sm">
            <p className="app-p" style={{ margin: 0 }}>
              {PROFILE_REMINDER_MESSAGE}
            </p>
            {!expanded ? (
              <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
                <Button size="sm" onClick={openEditor}>
                  Review &amp; update profile
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => dismissReminder(evaluation.activitySignature)}
                >
                  Dismiss
                </Button>
              </div>
            ) : null}
          </div>
        </NoticeBanner>

        {expanded ? (
          <div className="app-stack app-stack--sm" style={{ minWidth: 0, paddingTop: 4 }}>
            <div className="app-row app-row--between" style={{ flexWrap: "wrap", gap: 8 }}>
              <Badge tone="mastered" icon="shield-check">
                All notes, quizzes, flashcards &amp; progress preserved
              </Badge>
              {hasSuggestions ? (
                <Button size="sm" variant="secondary" icon="sparkles" onClick={applySuggested}>
                  Fill from current activity ({evaluation.suggestedFields.exam_or_certification || evaluation.suggestedFields.target_company})
                </Button>
              ) : null}
            </div>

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

            <Input
              label="Exam or certification preparation"
              value={examOrCert}
              onChange={(e) => {
                setExamOrCert(e.target.value);
                markDirty("exam_or_certification");
              }}
              placeholder="e.g. Tata Steel Apprenticeship Exam"
              maxLength={160}
            />

            <Input
              label="Target company or organisation"
              value={targetCompany}
              onChange={(e) => {
                setTargetCompany(e.target.value);
                markDirty("target_company");
              }}
              placeholder="e.g. Tata Steel"
              maxLength={160}
            />

            <Input
              label="Training programme or apprenticeship"
              value={roleOrApprenticeship}
              onChange={(e) => {
                setRoleOrApprenticeship(e.target.value);
                markDirty("role_or_apprenticeship");
              }}
              placeholder="e.g. Trade Apprentice · Mechanical / Fitter"
              maxLength={160}
            />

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
              placeholder="e.g. Master mechanical power transmission and workshop calculations"
              maxLength={400}
            />

            <Input
              label="Interests & preferred subjects"
              value={interestsText}
              onChange={(e) => {
                setInterestsText(e.target.value);
                markDirty("preferred_subjects");
              }}
              placeholder="e.g. Transmission of Motion and Power, Belt & Gear Drives, Industrial Safety"
              hint="Comma-separated topics prioritised in your recommendations"
              maxLength={300}
            />

            <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
              <Button size="sm" loading={saving} onClick={handleSave}>
                Save profile updates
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
