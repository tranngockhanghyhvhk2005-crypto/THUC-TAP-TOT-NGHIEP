import { ChatHistoryModel } from "../db/models/ChatHistory.js";
import { chatAgent } from "../agents/chatAgent.js";
import { UploadedFileModel } from "../db/models/UploadedFile.js";

export interface ChatQueryInput {
  userId: string;
  message: string;
  historyId?: string;
  fileIds?: string[];
}

export const chatService = {
  async query(input: ChatQueryInput) {
    // Nếu có historyId, nối tiếp cùng đoạn chat; nếu không, tạo mới
    let sessionId: string;
    let isNew = false;

    const existing = input.historyId
      ? await ChatHistoryModel.findOne({ _id: input.historyId, userId: input.userId })
      : null;
    let existingTitle = existing?.title as string | undefined;

    const fileDocs =
      input.fileIds?.length
        ? await UploadedFileModel.find({
            _id: { $in: input.fileIds },
            userId: input.userId
          })
            .select({ extractedText: 1, originalName: 1, mimeType: 1 })
            .lean()
        : [];

    const fileContextText = (fileDocs as any[])
      .map((d) => {
        const text = String(d.extractedText || "").trim();
        if (!text) return "";
        return `--- ${String(d.originalName || "file")} (${String(d.mimeType || "")}) ---\n${text.slice(0, 12_000)}`;
      })
      .filter(Boolean)
      .join("\n\n");

    if (existing) {
      sessionId = String(existing._id);
      await ChatHistoryModel.updateOne(
        { _id: existing._id },
        {
          $push: { messages: { role: "user", content: input.message } },
          $set: { updatedAt: new Date() }
        }
      );
    } else {
      const created = await ChatHistoryModel.create({
      userId: input.userId,
      messages: [{ role: "user", content: input.message }]
    });
      sessionId = String(created._id);
      isNew = true;
    }

    try {
    // Get message history for context (last 5 messages)
    const messageHistory = existing?.messages 
      ? existing.messages.slice(-5).map((m: any) => ({
          role: m.role as "user" | "assistant",
          content: m.content as string
        }))
      : [];
    
    const isFirstMessage = !existing || existing.messages.length === 0;

    const agentOut = await chatAgent.run({
      userId: input.userId,
        message: input.message,
        fileContextText,
        messageHistory: messageHistory.length > 0 ? messageHistory : undefined,
        isFirstMessage
    });

      const titleToSet =
        isNew || !existingTitle
          ? agentOut.title || input.message.slice(0, 48)
          : undefined;

      const setPatch: Record<string, unknown> = {
        updatedAt: new Date()
      };
      if (titleToSet) setPatch.title = titleToSet;

      await ChatHistoryModel.updateOne(
        { _id: sessionId },
        {
      $push: { messages: { role: "assistant", content: agentOut.answer } },
          $set: setPatch
        }
      );

    return {
        sessionId,
      answer: agentOut.answer,
        sources: agentOut.sources,
        isNew
    };
    } catch (err) {
      console.error("chatService.query error:", err);
      const fallback = "Xin lỗi, đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại.";
      await ChatHistoryModel.updateOne(
        { _id: sessionId },
        {
          $push: { messages: { role: "assistant", content: fallback } },
          $set: {
            title: isNew || !existingTitle ? input.message.slice(0, 48) : existingTitle,
            updatedAt: new Date()
          }
        }
      );
      return {
        sessionId,
        answer: fallback,
        sources: [],
        isNew
      };
    }
  }
};

