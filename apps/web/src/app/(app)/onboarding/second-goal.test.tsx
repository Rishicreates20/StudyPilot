// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultLearnerProfile, loadLearningMemory, setMemoryOwner, updateLearnerProfileMemory, type LearnerProfileContext,
} from "@/features/learning-context/memory";

type Me = { daily_minutes: number; preferred_language: string; learning_level: string; preferences: Record<string, unknown> };
const server = vi.hoisted(() => ({ me: undefined as unknown }));
const toast = vi.hoisted(() => vi.fn());
const updateMe = vi.hoisted(() => vi.fn<(body: Record<string, unknown>) => Promise<object>>(async () => ({})));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams("new=1"),
}));
vi.mock("@/components/providers/auth", () => ({ useAuth: () => ({ session: null }) }));
vi.mock("@/components/providers/toast", () => ({ useToast: () => toast }));
vi.mock("@/components/shell/frame", () => ({ Frame: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/shell/preview-banner", () => ({ PreviewBanner: () => null }));
vi.mock("@/lib/api/queries", () => ({
  qk: { me: ["me"] },
  useMe: () => ({ data: server.me }),
  useDocuments: () => ({ data: [] }),
  useGoals: () => ({ data: [] }),
  useJob: () => ({ data: undefined }),
  useRoadmap: () => ({ data: undefined }),
}));
vi.mock("@/lib/mutations", () => ({
  mutations: {
    updateMe,
    createGoal: vi.fn(async () => ({ id: "g2", title: "Python", plan_days: 30 })),
    generateRoadmap: vi.fn(async () => ({ job_id: "j1" })),
  },
}));

import OnboardingPage from "./page";

const saved: LearnerProfileContext = {
  ...defaultLearnerProfile(), exam_or_certification: "UPSC", target_company: "Civil Services", learning_goals: "Clear prelims",
};
const account = (ctx?: LearnerProfileContext): Me => ({
  daily_minutes: 45, preferred_language: "en", learning_level: "beginner",
  preferences: { use_my_documents_in_lessons: false, ...(ctx ? { learning_context: ctx } : {}) },
});

const client = new QueryClient();
const page = () => <QueryClientProvider client={client}><OnboardingPage /></QueryClientProvider>;
const inBrowser = () => loadLearningMemory().profile;
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function addGoal() {
  fireEvent.change(screen.getByLabelText("Your goal"), { target: { value: "Python" } });
  click(/continue/i);
  click(/build my plan/i);
  await waitFor(() => expect(updateMe).toHaveBeenCalled());
  return updateMe.mock.calls[0][0] as { preferences?: { learning_context: LearnerProfileContext } };
}

describe("adding a second goal", () => {
  beforeEach(() => {
    localStorage.clear();
    setMemoryOwner(null);
    setMemoryOwner("asha");
    updateMe.mockClear();
    server.me = undefined;
  });
  afterEach(cleanup);

  it("keeps the profile saved in this browser", async () => {
    updateLearnerProfileMemory(saved);
    server.me = account(saved);
    render(page());
    const body = await addGoal();
    expect(inBrowser()).toMatchObject({ exam_or_certification: "UPSC", target_company: "Civil Services", learning_goals: "Clear prelims" });
    expect(body.preferences).toMatchObject({ use_my_documents_in_lessons: false, learning_context: { exam_or_certification: "UPSC" } });
  });

  it("keeps the account's profile on a new device, even when it arrives after the page opens", async () => {
    const view = render(page());
    // Nothing to type into yet, so the profile can't replace the learner's words when it arrives.
    expect(screen.queryByLabelText("Exam or certification")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/loading/i);
    server.me = account(saved);
    view.rerender(page());
    const body = await addGoal();
    expect(inBrowser().exam_or_certification).toBe("UPSC");
    expect(body.preferences?.learning_context.exam_or_certification).toBe("UPSC");
  });

  it("saves no blank profile if the account hasn't loaded", async () => {
    render(page());
    const body = await addGoal();
    expect(body).not.toHaveProperty("preferences");
    expect(inBrowser().updated_at).toBeUndefined();
  });

  it("still saves what a new learner types", async () => {
    const view = render(page());
    server.me = account();
    view.rerender(page());
    fireEvent.change(screen.getByLabelText("Exam or certification (optional)"), { target: { value: "IELTS" } });
    const body = await addGoal();
    expect(inBrowser().exam_or_certification).toBe("IELTS");
    expect(body.preferences?.learning_context.exam_or_certification).toBe("IELTS");
  });

  it("saves an edit to the account on Continue, before any plan is made", async () => {
    server.me = account(saved);
    render(page());
    click(/^edit$/i);
    fireEvent.change(screen.getByLabelText("Exam or certification (optional)"), { target: { value: "NEET" } });
    fireEvent.change(screen.getByLabelText("Your goal"), { target: { value: "Biology" } });
    click(/continue/i);
    await waitFor(() => expect(updateMe).toHaveBeenCalledTimes(1));
    expect(updateMe.mock.calls[0][0]).toMatchObject({
      preferences: { use_my_documents_in_lessons: false, learning_context: { exam_or_certification: "NEET", target_company: "Civil Services" } },
    });
  });

  it("keeps the level the learner picked when the account is read again", async () => {
    server.me = account(saved);
    const view = render(page());
    fireEvent.click(screen.getByText("Confident"));
    server.me = account(saved);
    view.rerender(page());
    await addGoal();
    await waitFor(() => expect(updateMe).toHaveBeenLastCalledWith(expect.objectContaining({ learning_level: "advanced" })));
  });

  it("says so if the early save fails, and still makes the plan", async () => {
    server.me = account(saved);
    render(page());
    updateMe.mockRejectedValueOnce(new Error("offline"));
    await addGoal();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", message: expect.stringContaining("isn't saved to your account yet") })));
    await waitFor(() => expect(updateMe).toHaveBeenLastCalledWith(expect.objectContaining({ learning_level: "beginner" })));
  });
});
