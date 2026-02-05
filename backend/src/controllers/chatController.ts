import type { Response } from "express";
import { z } from "zod";

import type { AuthedRequest } from "../middlewares/authMiddleware.js";
import { chatService } from "../services/chatService.js";

const querySchema = z.object({
  message: z.string().min(1),
  historyId: z.string().optional(),
  fileIds: z.array(z.string()).optional()
});

export async function queryController(req: AuthedRequest, res: Response) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ message: "Unauthorized" });

  const input = querySchema.parse(req.body);
  const out = await chatService.query({
    userId,
    message: input.message,
    historyId: input.historyId,
    fileIds: input.fileIds
  });
  res.json({
    response: out.answer,
    historyId: out.sessionId
  });
}

