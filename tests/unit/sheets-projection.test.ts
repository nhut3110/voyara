import { describe, expect, it } from "vitest";
import sheetsContract from "@contracts/sheets-projection.json";
import {
  formatDeletedExpenseSlotRow,
  formatExpenseProjectionRow,
} from "@/server/integrations/google-sheets/projection";

describe("Google Sheets projection contract (SHEET-04, SHEET-07)", () => {
  it("emits exact 25 stringValue columns matching docs/contracts/sheets-projection.json and respects note opt-in", () => {
    const sample = {
      expenseId: "exp-101",
      expenseVersion: 3,
      expenseStage: "preparation" as const,
      paymentDate: "2026-11-15",
      title: "=SUM(A1:A10)",
      categorySlug: "visa-documents",
      categoryLabel: "Visa / giấy tờ",
      payerKind: "external" as const,
      payerName: "Mẹ",
      originalCurrency: "VND",
      originalScale: 0,
      originalAmountMinor: "1500000",
      homeCurrency: "VND",
      homeScale: 0,
      homeAmountMinor: "1500000",
      fxMode: "identity" as const,
      rateHomePerOriginal: "1",
      fxObservedDate: null,
      fxProvider: null,
      note: "Hồ sơ nộp lãnh sự",
      hasAttachment: true,
      createdAt: "2026-11-15T08:00:00Z",
      updatedAt: "2026-11-15T08:05:00Z",
      sourceSequence: "42",
    };

    const rowNoNote = formatExpenseProjectionRow(sample, { includeNotes: false });
    expect(rowNoNote.cells).toHaveLength(sheetsContract.columns.length);
    expect(rowNoNote.cells.every((c) => "stringValue" in c.userEnteredValue)).toBe(true);
    // note is index 19 in contract
    const noteIndex = sheetsContract.columns.findIndex((c) => c.key === "note");
    expect(rowNoNote.cells[noteIndex]?.userEnteredValue.stringValue).toBe("");
    // title preserves exact string inside explicit stringValue (no USER_ENTERED formula evaluation)
    const titleIndex = sheetsContract.columns.findIndex((c) => c.key === "title");
    expect(rowNoNote.cells[titleIndex]?.userEnteredValue.stringValue).toBe("=SUM(A1:A10)");

    const rowWithNote = formatExpenseProjectionRow(sample, { includeNotes: true });
    expect(rowWithNote.cells[noteIndex]?.userEnteredValue.stringValue).toBe(
      "Hồ sơ nộp lãnh sự"
    );

    const tombstone = formatDeletedExpenseSlotRow({
      expenseId: "exp-101",
      expenseVersion: 4,
      sourceSequence: "43",
    });
    expect(tombstone.cells).toHaveLength(sheetsContract.columns.length);
    const statusIdx = sheetsContract.columns.findIndex((c) => c.key === "record_status");
    expect(tombstone.cells[statusIdx]?.userEnteredValue.stringValue).toBe("deleted");
    expect(tombstone.cells[titleIndex]?.userEnteredValue.stringValue).toBe("");
  });
});
