// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TutorDone } from "@/lib/api/types";

vi.mock("@/lib/api/client", () => ({ api: { GET: vi.fn() }, unwrap: (p: unknown) => p }));
vi.mock("@/lib/env", () => ({ isDemo: false, env: {} }));
vi.mock("@/components/shell/desktop", () => ({ useDesktopShell: () => true }));
vi.mock("./stream", () => ({ askTutor: vi.fn() }));

import { api } from "@/lib/api/client";
import { askTutor } from "./stream";
import { Tutor } from "./tutor";

const done: TutorDone = { history_id: "h", unsaved: false, citations: [], web_status: "off", web_sources: [] };
let webSearch = true;

beforeEach(() => {
  vi.mocked(api.GET).mockImplementation(((path: string) =>
    Promise.resolve(path.endsWith("/options") ? { web_search: webSearch } : { enabled: true, turns: [] })) as never);
  vi.mocked(askTutor).mockResolvedValue(done);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = () => render(
  <QueryClientProvider client={new QueryClient()}><Tutor place="vault" suggestions={[]} dock={false} /></QueryClientProvider>,
);
const send = (r: ReturnType<typeof show>) => {
  fireEvent.change(r.getByLabelText("Message your tutor"), { target: { value: "When is GATE?" } });
  fireEvent.click(r.getByRole("button", { name: "Send" }));
  return vi.mocked(askTutor).mock.calls[0]![0];
};

it("keeps its draft but can't be reached while another chat covers it", () => {
  const client = new QueryClient();
  const chat = (covered: boolean) => <QueryClientProvider client={client}><Tutor place="vault" suggestions={[]} dock={false} covered={covered} /></QueryClientProvider>;
  const r = render(chat(false));
  const box = r.getByLabelText("Message your tutor") as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: "half a thought" } });
  r.rerender(chat(true));
  expect([box.closest("aside")!.hasAttribute("inert"), box.isConnected, box.value]).toEqual([true, true, "half a thought"]);
});

describe("web search in the tutor chat", () => {
  it("is used only after the learner turns it on, and links its sources", async () => {
    vi.mocked(askTutor).mockImplementation(async (_b, onText) => {
      onText("GATE is on 6 February [1].");
      return { ...done, web_status: "searched", web_sources: [{ number: 1, title: "GATE dates", url: "https://gate.example/d", site: "gate.example", published: null }] };
    });
    const r = show();
    const chip = await r.findByRole("button", { name: "Search the web too" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip);
    const body = send(r);
    expect([body.web, !!body.timezone]).toEqual([true, true]);
    expect((await r.findByRole("link", { name: "GATE dates" })).getAttribute("href")).toBe("https://gate.example/d");
  });

  it("stays off by default", async () => {
    const r = show();
    await r.findByRole("button", { name: "Search the web too" });
    expect(send(r).web).toBe(false);
  });

  it("isn't offered when the server can't search", async () => {
    webSearch = false;
    const r = show();
    await waitFor(() => expect(api.GET).toHaveBeenCalledTimes(2));
    expect(send(r).web).toBe(false);
    expect(r.queryByRole("button", { name: "Search the web too" })).toBeNull();
    webSearch = true;
  });

  it("says when a reply wasn't saved, even if earlier messages didn't load", async () => {
    vi.mocked(api.GET).mockRejectedValue(new Error("down"));
    vi.mocked(askTutor).mockResolvedValue({ ...done, history_id: null, unsaved: true });
    const r = show();
    send(r);
    expect(await r.findByText(/couldn't be saved/)).toBeTruthy();
  });
});
