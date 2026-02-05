import mongoose, { type InferSchemaType } from "mongoose";

const uploadedFileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    extractedText: { type: String, required: false, default: "" }
  },
  { timestamps: true }
);

export type UploadedFileDoc = InferSchemaType<typeof uploadedFileSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const UploadedFileModel =
  mongoose.models.UploadedFile || mongoose.model("UploadedFile", uploadedFileSchema);

