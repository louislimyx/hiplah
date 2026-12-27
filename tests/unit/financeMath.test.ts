import { describe, expect, it } from "vitest";
import {
  calculateEqualSplits,
  computeBalancesAndSettlements,
  convertMinorAmount,
  deriveCrossRate,
  formatFxRateDisplay,
  formatMinorAmount,
  getCurrencyDecimals,
  majorToMinor,
  minorToMajor,
} from "@/lib/financeMath";

describe("zero-decimal currencies", () => {
  it.each(["VND", "IDR", "KRW", "JPY"])("%s has 0 decimals and never shows a fraction", (c) => {
    expect(getCurrencyDecimals(c)).toBe(0);
    expect(formatMinorAmount(1234567, c)).toBe(`${c} 1,234,567`);
    expect(majorToMinor(1234.6, c)).toBe(1235);
    expect(minorToMajor(1235, c)).toBe(1235);
  });

  it("two-decimal currencies keep cents and signs", () => {
    expect(formatMinorAmount(123456, "SGD")).toBe("SGD 1,234.56");
    expect(formatMinorAmount(-500, "USD")).toBe("-USD 5.00");
    expect(formatMinorAmount(500, "USD", { signed: true, omitCode: true })).toBe("+5.00");
  });
});

describe("low-unit FX scaling", () => {
  it("scales VND to 1,000 units so it never reads 0.0000", () => {
    const rate = 0.000051;
    const out = formatFxRateDisplay(rate, "vnd", "sgd");
    expect(out.unit).toBe(1000);
    expect(out.fullLabel).toBe("1,000 VND = 0.0510 SGD");
    expect(out.valueLabel).not.toContain("0.0000");
  });

  it("never shows 0.0000 for any realistic tiny rate", () => {
    for (const rate of [0.00005, 0.0001, 0.00009, 0.0088, 0.000012]) {
      expect(formatFxRateDisplay(rate, "IDR", "SGD").valueLabel).not.toMatch(/^0\.0000/);
    }
  });

  it("leaves normal rates unscaled and large scaled values grouped", () => {
    expect(formatFxRateDisplay(0.92, "USD", "EUR").fullLabel).toBe("1 USD = 0.9200 EUR");
    expect(formatFxRateDisplay(1350, "USD", "KRW").fullLabel).toBe("1 USD = 1,350.00 KRW");
  });

  it("derives cross rates via USD and rejects bad rates", () => {
    const rates = { SGD: 1.35, VND: 25000 };
    expect(deriveCrossRate(rates, "VND", "SGD")).toBeCloseTo(1.35 / 25000, 10);
    expect(deriveCrossRate(rates, "USD", "SGD")).toBe(1.35);
    expect(deriveCrossRate(rates, "SGD", "SGD")).toBe(1);
    expect(deriveCrossRate(rates, "XXX", "SGD")).toBeNull();
    expect(deriveCrossRate({ SGD: 0 }, "SGD", "USD")).toBeNull();
  });

  it("converts across minor-unit scales", () => {
    // VND 1,000,000 at 0.000054 SGD/VND = SGD 54.00
    expect(convertMinorAmount(1_000_000, "VND", "SGD", 0.000054)).toBe(5400);
    // SGD 54.00 -> JPY at 110 = JPY 5,940
    expect(convertMinorAmount(5400, "SGD", "JPY", 110)).toBe(5940);
  });
});

describe("splits and settlements", () => {
  it("equal splits sum exactly to the total (largest remainder)", () => {
    const res = calculateEqualSplits(1000, 1000, ["a", "b", "c"]);
    if ("error" in res) throw new Error(res.error);
    expect(res.splits.reduce((s, x) => s + x.amountMinor, 0)).toBe(1000);
    expect(res.splits.map((s) => s.amountMinor).sort()).toEqual([333, 333, 334]);
  });

  it("rejects empty member lists and non-positive amounts", () => {
    expect("error" in calculateEqualSplits(100, 100, [])).toBe(true);
    expect("error" in calculateEqualSplits(0, 0, ["a"])).toBe(true);
  });

  it("net settlement is zero-sum and clears every balance (multi-currency base)", () => {
    // Entries are already converted to base currency minor units.
    const { balances, settlements, totalSpentMinor } = computeBalancesAndSettlements(
      ["a", "b", "c"],
      [
        {
          entry_type: "expense",
          paid_by_member_id: "a",
          base_amount_minor: 9000,
          splits: [
            { member_id: "a", base_amount_minor: 3000 },
            { member_id: "b", base_amount_minor: 3000 },
            { member_id: "c", base_amount_minor: 3000 },
          ],
        },
        {
          entry_type: "expense",
          paid_by_member_id: "b",
          base_amount_minor: 5400, // e.g. VND 1,000,000 converted
          splits: [
            { member_id: "a", base_amount_minor: 1800 },
            { member_id: "b", base_amount_minor: 1800 },
            { member_id: "c", base_amount_minor: 1800 },
          ],
        },
      ],
    );
    expect(totalSpentMinor).toBe(14400);
    expect(balances.reduce((s, b) => s + b.netMinor, 0)).toBe(0);

    const net = new Map(balances.map((b) => [b.memberId, b.netMinor]));
    for (const s of settlements) {
      net.set(s.fromMemberId, (net.get(s.fromMemberId) ?? 0) + s.amountMinor);
      net.set(s.toMemberId, (net.get(s.toMemberId) ?? 0) - s.amountMinor);
    }
    expect([...net.values()].every((v) => v === 0)).toBe(true);
    expect(settlements.length).toBeLessThanOrEqual(2);
  });

  it("a recorded settlement entry offsets the balance without adding spend", () => {
    const { balances, settlements, totalSpentMinor } = computeBalancesAndSettlements(
      ["a", "b"],
      [
        {
          entry_type: "expense",
          paid_by_member_id: "a",
          base_amount_minor: 1000,
          splits: [{ member_id: "b", base_amount_minor: 1000 }],
        },
        {
          entry_type: "settlement",
          paid_by_member_id: "b",
          base_amount_minor: 1000,
          splits: [{ member_id: "a", base_amount_minor: 1000 }],
        },
      ],
    );
    expect(totalSpentMinor).toBe(1000);
    expect(balances.every((b) => b.netMinor === 0)).toBe(true);
    expect(settlements).toEqual([]);
  });
});
