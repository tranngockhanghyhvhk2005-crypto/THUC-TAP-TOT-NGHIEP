import type { Response } from "express";

import type { AuthedRequest } from "../middlewares/authMiddleware.js";
import { UploadedFileModel } from "../db/models/UploadedFile.js";
import { fileService } from "../services/fileService.js";
import { chunkText } from "../rag/chunker.js";
import { embed } from "../rag/embedder.js";
import { getVectorAdapter } from "../vector/vectorClient.js";

export async function uploadFilesController(req: AuthedRequest, res: Response) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  const files = (req as any).files as Array<{
    buffer: Buffer;
    originalname: string;
    mimetype: string;
    size: number;
  }> | undefined;

  if (!files?.length) return res.status(400).json({ message: "Không có tệp đính kèm." });

  const saved = await Promise.all(
    files.map(async (f) => {
      const extracted = await fileService.extractText({
        buffer: f.buffer,
        originalName: f.originalname,
        mimeType: f.mimetype
      });

      const doc = await UploadedFileModel.create({
        userId,
        originalName: f.originalname,
        mimeType: f.mimetype,
        size: f.size,
        extractedText: extracted.extractedText
      });

      // Ingest vào vector DB nếu có text
      if (extracted.extractedText.trim()) {
        try {
          const adapter = await getVectorAdapter();
          const chunks = chunkText(
            {
              id: String(doc._id),
              title: f.originalname,
              text: extracted.extractedText,
              sourceUri: f.originalname
            },
            { chunkSizeTokens: 500 }
          );
          if (chunks.length) {
            const vectors = await Promise.all(
              chunks.map(async (c) => ({
                id: c.id,
                text: c.text,
                metadata: {
                  userId,
                  fileId: String(doc._id),
                  title: c.title,
                  sourceUri: c.sourceUri,
                  chunkIndex: c.chunkIndex
                },
                embedding: await embed(c.text)
              }))
            );
            await adapter.addDocuments(vectors);
          }
        } catch (err) {
          // Không chặn upload nếu vector lỗi
          console.error("Vector ingest error:", err);
        }
      }

      return {
        id: String(doc._id),
        name: f.originalname,
        mimeType: f.mimetype,
        kind: extracted.kind,
        hasText: Boolean(extracted.extractedText?.trim())
      };
    })
  );

  res.json({ files: saved });
}

