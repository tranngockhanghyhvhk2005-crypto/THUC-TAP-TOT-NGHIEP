import mammoth from "mammoth";
import pdfParse from "pdf-parse";
import * as XLSX from "xlsx";
import { createWorker } from "tesseract.js";

export type ExtractedFile = {
  extractedText: string;
  kind: "image" | "sheet" | "doc" | "text" | "file";
};

function safeUtf8(buf: Buffer): string {
  try {
    return buf.toString("utf8");
  } catch {
    return "";
  }
}

async function runOcr(buffer: Buffer): Promise<string> {
  if (!buffer?.length) return "";
  try {
    const worker = await createWorker("eng", 1, { logger: () => undefined });
    try {
      const { data } = await worker.recognize(buffer);
      return (data?.text || "").trim();
    } finally {
      await worker.terminate();
    }
  } catch (err) {
    console.error("OCR worker error:", err);
    return "";
  }
}

export const fileService = {
  async extractText(input: { buffer: Buffer; originalName: string; mimeType: string }): Promise<ExtractedFile> {
    const name = input.originalName.toLowerCase();
    const mime = input.mimeType.toLowerCase();

    // Images: (chưa OCR) -> trả rỗng, để agent biết là ảnh
    if (mime.startsWith("image/")) {
      const enableOcr = (process.env.ENABLE_OCR || "").toLowerCase() === "true";
      if (!enableOcr) return { extractedText: "", kind: "image" };
      try {
        const text = await runOcr(input.buffer);
        return { extractedText: text, kind: "image" };
      } catch (err) {
        console.error("OCR error:", err);
        return { extractedText: "", kind: "image" };
      }
    }

    // PDF
    if (mime === "application/pdf" || name.endsWith(".pdf")) {
      const out = await pdfParse(input.buffer);
      return { extractedText: (out.text || "").trim(), kind: "doc" };
    }

    // DOCX
    if (mime.includes("officedocument.wordprocessingml") || name.endsWith(".docx")) {
      const out = await mammoth.extractRawText({ buffer: input.buffer });
      return { extractedText: (out.value || "").trim(), kind: "doc" };
    }

    // XLSX / XLS / CSV
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      const wb = XLSX.read(input.buffer, { type: "buffer" });
      const texts: string[] = [];
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) as any[][];
        if (!rows || rows.length === 0) continue;
        const rowCount = rows.length;
        const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
        const headers = rows[0]?.join("\t") || "";
        const sampleRows = rows.slice(1, 11).map((r) => r.join("\t")).join("\n");
        const block =
          `--- Sheet: ${sheetName} (rows: ${rowCount}, cols: ${colCount}) ---\n` +
          (headers ? `Headers: ${headers}\n` : "") +
          (sampleRows ? `Sample:\n${sampleRows}\n` : "");
        texts.push(block.trim());
      }
      return { extractedText: texts.join("\n\n").trim(), kind: "sheet" };
    }

    if (name.endsWith(".csv")) {
      return { extractedText: safeUtf8(input.buffer).trim(), kind: "sheet" };
    }

    // Text-like
    if (name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".json") || name.endsWith(".xml")) {
      return { extractedText: safeUtf8(input.buffer).trim(), kind: "text" };
    }

    // Fallback
    return { extractedText: safeUtf8(input.buffer).trim(), kind: "file" };
  }
};

