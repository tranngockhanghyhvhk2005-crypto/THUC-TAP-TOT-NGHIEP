import { ChatHistoryModel } from "../db/models/ChatHistory.js";

export interface ListHistoryInput {
  userId: string;
}

export interface ClearHistoryInput {
  userId: string;
}

export interface UpdateHistoryInput {
  userId: string;
  historyId: string;
  title?: string;
  pinned?: boolean;
}

export interface DeleteOneInput {
  userId: string;
  historyId: string;
}

export const historyService = {
  async list(input: ListHistoryInput) {
    // Sort: pinned items first, then by updatedAt (most recent first)
    // This ensures recent chats appear at the top
    const docs = (await ChatHistoryModel.find({ userId: input.userId })
      .sort({ pinned: -1, updatedAt: -1, createdAt: -1 })
      .limit(50)
      .lean()) as any[];

    return docs.map((d) => ({
      id: String(d._id),
      userId: String(d.userId),
      createdAt: new Date(d.createdAt).toISOString(),
      updatedAt: new Date(d.updatedAt).toISOString(),
      messages: d.messages || [],
      title: d.title || null,
      pinned: !!d.pinned
    }));
  },

  async getById(historyId: string, userId: string) {
    const doc = (await ChatHistoryModel.findOne({ _id: historyId, userId }).lean()) as any;
    if (!doc) return null;
    return {
      id: String(doc._id),
      userId: String(doc.userId),
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
      messages: doc.messages || [],
      title: doc.title || null,
      pinned: !!doc.pinned
    };
  },

  async clear(input: ClearHistoryInput) {
    await ChatHistoryModel.deleteMany({ userId: input.userId });
    return { ok: true };
  },

  async update(input: UpdateHistoryInput) {
    const patch: Record<string, unknown> = {};
    if (typeof input.title === "string") patch.title = input.title;
    if (typeof input.pinned === "boolean") patch.pinned = input.pinned;
    if (Object.keys(patch).length === 0) return null;

    const doc = (await ChatHistoryModel.findOneAndUpdate(
      { _id: input.historyId, userId: input.userId },
      { $set: patch, $currentDate: { updatedAt: true } },
      { new: true }
    ).lean()) as any;
    if (!doc) return null;
    return {
      id: String(doc._id),
      userId: String(doc.userId),
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
      messages: doc.messages || [],
      title: doc.title || null,
      pinned: !!doc.pinned
    };
  },

  async deleteOne(input: DeleteOneInput) {
    await ChatHistoryModel.deleteOne({ _id: input.historyId, userId: input.userId });
    return { ok: true };
  }
};
