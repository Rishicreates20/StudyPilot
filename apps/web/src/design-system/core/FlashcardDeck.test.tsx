// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FlashcardDeck } from "./FlashcardDeck";

const cards = ["a", "b", "c"].map((id) => ({ id, front: `Question ${id}`, back: `Answer ${id}`, interval: 4 }));
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });
const onCard = (n: number, id: string, of = 3) => {
  expect(screen.getByText(`Card ${n} of ${of}`)).toBeTruthy();
  expect(screen.getByRole("button", { name: new RegExp(`Prompt: Question ${id}`) })).toBeTruthy(); // front side up
};
const tally = () => screen.getAllByRole("listitem").map((li) => li.textContent);

const onRate = vi.fn();
const onFinish = vi.fn();
const onExit = vi.fn();
const deck = (list = cards) => <FlashcardDeck cards={list} onRate={onRate} onFinish={onFinish} onExit={onExit} />;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("FlashcardDeck", () => {
  it("reviews a 3-card deck to the end using only ratings", () => {
    render(deck());
    onCard(1, "a");
    press("Show answer");
    press(/^Again/); // "Again" moves on too; it used to bring the same card back
    onCard(2, "b");
    press("Show answer");
    press(/^Good/);
    onCard(3, "c");
    press("Show answer");
    press(/^Easy/);

    expect(screen.getByText("Deck done")).toBeTruthy();
    expect(onRate.mock.calls.map(([c, r]) => [c.id, r])).toEqual([["a", "again"], ["b", "good"], ["c", "easy"]]);
    expect(tally()).toEqual(["1 Again", "1 Good", "1 Easy"]);
    expect(onFinish).toHaveBeenCalledTimes(1);
    press("Back to Today");
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("skips every card without rating any, then starts again", () => {
    render(deck());
    press("Skip");
    onCard(2, "b");
    press("Skip");
    onCard(3, "c");
    press("Skip and finish");
    expect(screen.getByText("Deck done")).toBeTruthy();
    expect(tally()).toEqual(["3 Skipped"]);
    expect(onRate).not.toHaveBeenCalled();
    press("Review again");
    onCard(1, "a");
  });

  it("finishes a one-card deck on Again", () => {
    render(deck([cards[0]]));
    press("Show answer");
    press(/^Again/);
    expect(screen.getByText("Deck done")).toBeTruthy();
  });

  it("works from the keyboard, and rates only once the answer is showing", () => {
    render(deck());
    key("3");
    onCard(1, "a");
    key(" ");
    key("3");
    onCard(2, "b");
    key("ArrowRight");
    onCard(3, "c");
    key("ArrowLeft");
    onCard(2, "b");
    expect(onRate.mock.calls.map(([c, r]) => [c.id, r])).toEqual([["a", "good"]]);
  });

  it("counts a card once when the learner goes back and changes the rating", () => {
    render(deck());
    press("Show answer");
    press(/^Easy/);
    press("Previous");
    press("Show answer");
    press(/^Hard/);
    press("Skip");
    press("Skip and finish");
    expect(tally()).toEqual(["1 Hard", "2 Skipped"]);
  });

  it("moves on with a swipe, without flipping the card", () => {
    const { container } = render(deck());
    const swipe = (from: number, to: number) => {
      const stage = container.querySelector(".sp-fdeck__stage")!;
      fireEvent(stage, new MouseEvent("pointerdown", { bubbles: true, clientX: from }));
      fireEvent(stage, new MouseEvent("pointerup", { bubbles: true, clientX: to }));
    };
    swipe(200, 100);
    onCard(2, "b");
    swipe(100, 200);
    onCard(1, "a");
    swipe(100, 80); // too short: a tap, not a swipe
    onCard(1, "a");
  });

  it("shows the scheduler's own intervals, or ×1.2 / ×2.2 / ×3.5 without them", () => {
    const { unmount } = render(deck());
    press("Show answer");
    expect(screen.getByRole("group", { name: "Rate your recall" }).textContent).toBe("Again< 1 hrHard5dGood9dEasy14d");
    unmount();
    render(deck([{ ...cards[0], ...{ intervals: { again: "< 1 hr", hard: "2d", good: "6d", easy: "15d" } } }]));
    press("Show answer");
    expect(screen.getByRole("group", { name: "Rate your recall" }).textContent).toBe("Again< 1 hrHard2dGood6dEasy15d");
  });

  it("says so when nothing is due", () => {
    render(deck([]));
    expect(screen.getByText("No cards due")).toBeTruthy();
  });
});
