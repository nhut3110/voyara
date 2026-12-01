import { describe, it, expect } from "vitest";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";
import { readFile } from "node:fs/promises";
import {
  rowsFromGrid,
  validateBatchRow,
  batchRowSchema,
} from "@/lib/expense-import";
const defaults = {
  currency: "CNY",
  date: "2026-11-20",
  start: "2026-11-21",
  end: "2026-11-30",
};
describe("expense import contract", () => {
  it("reads a real XLSX worksheet with numeric cells without losing minor units", async () => {
    const grid = await readSheet(
      await readFile("tests/fixtures/expense-import.xlsx"),
    );
    const [row] = rowsFromGrid(grid, defaults);
    expect(validateBatchRow(row!, "VND")).toBe("1250");
  });
  it("preserves quoted titles and notes and infers preparation", () => {
    const grid = Papa.parse<string[]>(
      '\uFEFFtitle,amount,note\r\n"Hotpot, dinner",800,"line one\nline two"',
    ).data;
    const [row] = rowsFromGrid(grid, defaults);
    expect(row).toMatchObject({
      title: "Hotpot, dinner",
      amount: "800",
      note: "line one\nline two",
      currency: "CNY",
      stage: "preparation",
    });
    expect(validateBatchRow(row!, "VND")).toBe("80000");
  });
  it("rejects unknown or duplicate columns and oversized imports", () => {
    expect(() =>
      rowsFromGrid(
        [
          ["title", "amount", "formula"],
          ["A", 1, "=1"],
        ],
        defaults,
      ),
    ).toThrow();
    expect(() =>
      rowsFromGrid(
        [
          ["title", "amount", "amount"],
          ["A", 1, 2],
        ],
        defaults,
      ),
    ).toThrow();
    expect(() =>
      rowsFromGrid(
        [["title", "amount"], ...Array.from({ length: 26 }, () => ["A", 1])],
        defaults,
      ),
    ).toThrow(/25/);
  });
  it("rejects ambiguous amounts, precision overflow, impossible dates and conflicting FX", () => {
    const base = batchRowSchema.parse({
      title: "Lunch",
      amount: "1",
      currency: "CNY",
      category: "restaurants",
      date: defaults.date,
      stage: "preparation",
    });
    for (const change of [
      { amount: "1,000.00" },
      { amount: "1e3" },
      { amount: "-1" },
      { amount: "0" },
      { amount: "1.001" },
      { date: "2026-02-30" },
      { home_paid: "100", rate: "20" },
    ])
      expect(() => validateBatchRow({ ...base, ...change }, "VND")).toThrow();
  });
  it("preserves intentional duplicates and formula-like text without evaluating it", () => {
    const rows = rowsFromGrid(
      [
        ["title", "amount"],
        ["=SUM(A1)", 1],
        ["=SUM(A1)", 1],
      ],
      defaults,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.title).toBe("=SUM(A1)");
  });
});
