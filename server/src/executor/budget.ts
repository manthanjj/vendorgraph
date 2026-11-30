export class SessionBudget {
  private usedCredits = 0;

  constructor(private readonly limitCredits: number) {
    if (limitCredits < 0) {
      throw new Error("Budget limitCredits must be non-negative");
    }
  }

  limit(): number {
    return this.limitCredits;
  }

  used(): number {
    return this.usedCredits;
  }

  remaining(): number {
    return Math.max(0, this.limitCredits - this.usedCredits);
  }

  canAfford(credits: number): boolean {
    return this.usedCredits + credits <= this.limitCredits;
  }

  reserve(credits: number): boolean {
    if (!this.canAfford(credits)) {
      return false;
    }
    this.usedCredits += credits;
    return true;
  }

  refund(credits: number): void {
    this.usedCredits = Math.max(0, this.usedCredits - credits);
  }
}
