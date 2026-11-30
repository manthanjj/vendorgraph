export type BreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface BreakerSnapshot {
  state: BreakerState;
  consecutiveFailures: number;
  openedAt: number | null;
}

export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, BreakerSnapshot>();

  constructor(
    private readonly failureThreshold = 5,
    private readonly openDurationMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  getState(registryId: string): BreakerSnapshot {
    const existing = this.breakers.get(registryId);
    if (!existing) {
      return { state: "CLOSED", consecutiveFailures: 0, openedAt: null };
    }
    if (
      existing.state === "OPEN" &&
      existing.openedAt !== null &&
      this.now() - existing.openedAt >= this.openDurationMs
    ) {
      const halfOpen: BreakerSnapshot = {
        state: "HALF_OPEN",
        consecutiveFailures: existing.consecutiveFailures,
        openedAt: existing.openedAt,
      };
      this.breakers.set(registryId, halfOpen);
      return halfOpen;
    }
    return existing;
  }

  canExecute(registryId: string): boolean {
    const snap = this.getState(registryId);
    return snap.state === "CLOSED" || snap.state === "HALF_OPEN";
  }

  recordSuccess(registryId: string): void {
    this.breakers.set(registryId, {
      state: "CLOSED",
      consecutiveFailures: 0,
      openedAt: null,
    });
  }

  recordFailure(registryId: string): BreakerSnapshot {
    const current = this.getState(registryId);
    if (current.state === "HALF_OPEN") {
      const reopened: BreakerSnapshot = {
        state: "OPEN",
        consecutiveFailures: current.consecutiveFailures + 1,
        openedAt: this.now(),
      };
      this.breakers.set(registryId, reopened);
      return reopened;
    }

    const nextFailures = current.consecutiveFailures + 1;
    if (nextFailures >= this.failureThreshold) {
      const opened: BreakerSnapshot = {
        state: "OPEN",
        consecutiveFailures: nextFailures,
        openedAt: this.now(),
      };
      this.breakers.set(registryId, opened);
      return opened;
    }

    const updated: BreakerSnapshot = {
      state: "CLOSED",
      consecutiveFailures: nextFailures,
      openedAt: null,
    };
    this.breakers.set(registryId, updated);
    return updated;
  }
}
