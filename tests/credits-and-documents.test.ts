import { describe, expect, it } from "vitest";
import { countWords, estimateSubmissionCredits } from "../src/lib/credits";
import {
  fuzzyMatchRoster,
  inferStudentFromFilename,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  parseClassRosterCsv,
  validateUploadFile,
} from "../src/lib/documents";
import {
  generateAssessmentCsv,
  generateAssessmentXlsx,
} from "../src/lib/export";

describe("Credits, Document Intake & Export (PRD FR-G1, FR-C5, FR-C6, FR-F1)", () => {
  it("calculates weighted credits accurately (FR-G1)", () => {
    expect(
      estimateSubmissionCredits({ source: "SHEET", wordCount: 450 })
    ).toBe(1);
    expect(
      estimateSubmissionCredits({ source: "PDF", wordCount: 1500 })
    ).toBe(1);
    expect(
      estimateSubmissionCredits({ source: "DOCX", wordCount: 1501 })
    ).toBe(2);
    expect(
      estimateSubmissionCredits({ source: "IMAGE", pageCount: 2 })
    ).toBe(6);
    expect(
      estimateSubmissionCredits({
        source: "PDF",
        pageCount: 3,
        isScannedPdf: true,
      })
    ).toBe(9);
    expect(countWords("satu dua tiga empat")).toBe(4);
  });

  it("enforces file size and MIME limits (FR-C5)", () => {
    expect(
      validateUploadFile({
        filename: "lembar1.jpg",
        mime: "image/jpeg",
        bytes: MAX_IMAGE_BYTES + 1,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "esai.pdf",
        mime: "application/pdf",
        bytes: MAX_PDF_BYTES + 1,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "script.exe",
        mime: "application/x-msdownload",
        bytes: 1024,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile({
        filename: "tugas.docx",
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes: 1024 * 500,
      })
    ).toEqual({ ok: true, kind: "DOCX" });
  });

  it("infers student identity from filenames and fuzzy-matches roster CSV (FR-C6)", () => {
    const inferred = inferStudentFromFilename("2024001_Alya_Putri_hal2.jpg");
    expect(inferred.studentRef).toBe("2024001");
    expect(inferred.studentName).toBe("Alya Putri");
    expect(inferred.pageOrderHint).toBe(2);

    const roster = parseClassRosterCsv(
      "Nama,NIS\nAlya Putri,2024001\nBima Pratama,2024002"
    );
    expect(roster).toHaveLength(2);

    const matched = fuzzyMatchRoster("Alya Putry", "", roster);
    expect(matched?.entry.studentName).toBe("Alya Putri");
    expect(matched?.entry.studentRef).toBe("2024001");
  });

  it("exports UTF-8 BOM CSV and valid XLSX buffer preserving order (FR-F1)", async () => {
    const questions = [{ no: 1, maxScore: 100 }];
    const rows = [
      {
        index: 1,
        studentName: "Siti Nurhaliza",
        studentRef: "001",
        status: "FINALIZED",
        flag: "GREEN",
        totalScore: 90,
        maxTotalScore: 100,
        overallFeedback: "Bagus sekali, pertahankan!",
        itemScores: { 1: 90 },
      },
    ];

    const csvBuf = generateAssessmentCsv({ questions, rows });
    // UTF-8 BOM bytes: EF BB BF
    expect(csvBuf[0]).toBe(0xef);
    expect(csvBuf[1]).toBe(0xbb);
    expect(csvBuf[2]).toBe(0xbf);
    expect(csvBuf.toString("utf8")).toContain("Siti Nurhaliza");

    const xlsxBuf = await generateAssessmentXlsx({
      title: "UTS Biologi",
      subject: "Biologi",
      questions,
      rows,
    });
    // XLSX is a zip archive starting with PK
    expect(xlsxBuf[0]).toBe(0x50);
    expect(xlsxBuf[1]).toBe(0x4b);
  });
});
