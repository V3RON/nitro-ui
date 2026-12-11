export interface TimerHandle {
  cancel(): void;
}

const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

export interface Clock {
  now(): number;
  setTimer(delayMs: number, callback: () => void): TimerHandle;
  cancel(handle: TimerHandle): void;
}

export function setTimerAt(clock: Clock, at: number, callback: () => void): () => void {
  let handle: TimerHandle;
  let cancelled = false;
  const arm = (): void => {
    handle = clock.setTimer(Math.min(Math.max(0, at - clock.now()), MAX_TIMER_DELAY_MS), () => {
      if (cancelled) return;
      if (clock.now() < at) arm();
      else callback();
    });
  };
  arm();
  return () => {
    cancelled = true;
    clock.cancel(handle);
  };
}

export class SystemClock implements Clock {
  now(): number {
    return Date.now();
  }

  setTimer(delayMs: number, callback: () => void): TimerHandle {
    const timer = setTimeout(callback, delayMs);
    return { cancel: () => clearTimeout(timer) };
  }

  cancel(handle: TimerHandle): void {
    handle.cancel();
  }
}

interface ScheduledTimer {
  readonly deadline: number;
  readonly id: number;
  readonly callback: () => void;
}

export class FakeClock implements Clock {
  #now: number;
  #nextTimerId = 0;
  readonly #timers = new Map<number, ScheduledTimer>();

  constructor(initialNow = 0) {
    this.#now = initialNow;
  }

  now(): number {
    return this.#now;
  }

  get pendingTimerCount(): number {
    return this.#timers.size;
  }

  setTimer(delayMs: number, callback: () => void): TimerHandle {
    const id = this.#nextTimerId;
    this.#nextTimerId += 1;
    this.#timers.set(id, {
      deadline: this.#now + (delayMs > MAX_TIMER_DELAY_MS ? 1 : Math.max(0, delayMs)),
      id: id,
      callback: callback,
    });

    return { cancel: () => { this.#timers.delete(id); } };
  }

  cancel(handle: TimerHandle): void {
    handle.cancel();
  }

  advance(milliseconds: number): void {
    const target = this.#now + milliseconds;
    let nextTimer = this.#nextTimerDueBy(target);

    while (nextTimer !== undefined) {
      this.#timers.delete(nextTimer.id);
      this.#now = nextTimer.deadline;
      nextTimer.callback();
      nextTimer = this.#nextTimerDueBy(target);
    }

    this.#now = target;
  }

  #nextTimerDueBy(target: number): ScheduledTimer | undefined {
    let selected: ScheduledTimer | undefined;

    for (const timer of this.#timers.values()) {
      if (
        timer.deadline <= target &&
        (selected === undefined ||
          timer.deadline < selected.deadline ||
          (timer.deadline === selected.deadline && timer.id < selected.id))
      ) {
        selected = timer;
      }
    }

    return selected;
  }
}
