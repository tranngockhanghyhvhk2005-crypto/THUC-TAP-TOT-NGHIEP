import { Router } from "express";
import multer from "multer";

import { queryController } from "../controllers/chatController.js";
import { uploadFilesController } from "../controllers/fileController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

export const chatRouter = Router();

chatRouter.post("/query", authMiddleware, queryController);
chatRouter.post(
  "/upload",
  authMiddleware,
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }).array("files", 10),
  uploadFilesController
);

