import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startBell } from "@/components/shell/bell";

const second = 1000;
const minute = 60 * second;

let visible = true;
let answer: () => Promise<number | null>;
const load = vi.fn<(signal: AbortSignal) => Promise<number | null>>(() => answer());
const show = vi.fn();
let bell: ReturnType<typeof startBell>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  visible = true;
  answer = async () => 3;
  bell = startBell({ load, show, isVisible: () => visible });
});
afterEach(() => {
  bell.stop();
  vi.useRealTimers();
});

const pass = (time: number) => vi.advanceTimersByTimeAsync(time);

test("the number comes with the page, and is asked for again after a minute", async () => {
  await pass(59 * second);
  expect(load).not.toHaveBeenCalled();
  await pass(second);
  expect(load).toHaveBeenCalledOnce();
  expect(show).toHaveBeenCalledExactlyOnceWith(3);
});

test("a tab that nobody uses stops within 5 minutes, and the next use asks at once", async () => {
  await pass(5 * minute);
  expect(load).toHaveBeenCalledTimes(4);
  await pass(8 * 60 * minute);
  expect(load).toHaveBeenCalledTimes(4);
  expect(vi.getTimerCount()).toBe(0);

  bell.used();
  bell.used();
  await pass(0);
  expect(load).toHaveBeenCalledTimes(5);
  await pass(minute);
  expect(load).toHaveBeenCalledTimes(6);
});

test("somebody who uses the page all the time asks once a minute", async () => {
  for (let time = 0; time < 10 * minute; time += second) {
    bell.used();
    await pass(second);
  }
  expect(load).toHaveBeenCalledTimes(10);
});

test("a hidden tab asks nothing, and coming back asks at once", async () => {
  visible = false;
  bell.seen();
  bell.used();
  await pass(3 * minute);
  bell.used();
  expect(load).not.toHaveBeenCalled();

  visible = true;
  bell.seen();
  await pass(0);
  expect(load).toHaveBeenCalledOnce();
  await pass(minute);
  expect(load).toHaveBeenCalledTimes(2);
});

test("after the login has ended, nothing is asked until another page of the app opens", async () => {
  answer = async () => null;
  await pass(minute);
  expect(load).toHaveBeenCalledOnce();
  expect(show).not.toHaveBeenCalled();
  await pass(2 * minute);
  bell.used();
  bell.seen();
  await pass(2 * minute);
  expect(load).toHaveBeenCalledOnce();

  answer = async () => 1;
  bell.opened();
  await pass(0);
  expect(show).toHaveBeenCalledExactlyOnceWith(1);
});

test("without a connection the number stays, and it is tried again a minute later", async () => {
  answer = async () => {
    throw new TypeError("Failed to fetch");
  };
  await pass(minute);
  expect(show).not.toHaveBeenCalled();
  answer = async () => 2;
  await pass(minute);
  expect(show).toHaveBeenCalledExactlyOnceWith(2);
});

test("a server that does not answer is given up after 10 seconds", async () => {
  answer = () => new Promise(() => {});
  bell.opened();
  bell.opened();
  await pass(9 * second);
  expect(load).toHaveBeenCalledOnce();
  expect(load.mock.calls[0][0].aborted).toBe(false);
  await pass(second);
  expect(load.mock.calls[0][0].aborted).toBe(true);
});

test("an answer from before the page got a new number does not count any more", async () => {
  let arrive: (count: number) => void = () => {};
  answer = () => new Promise((resolve) => (arrive = resolve));
  bell.opened();
  bell.stop();
  arrive(9);
  await pass(10 * minute);
  expect(show).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledOnce();
});
