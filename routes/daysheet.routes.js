
import express from "express";
import {
  streamDaySheets,
  upsertDaySheet,
  getDaySheetByDate,
  getDaySheets,
  deleteDaySheetByDate,
} from "../controllers/daysheet.controller.js";

const router = express.Router();

router.get("/stream", streamDaySheets);
router.post("/", upsertDaySheet);
router.get("/", getDaySheets);
router.get("/:date", getDaySheetByDate);
// router.delete("/:date", deleteDaySheetByDate);
// router.delete("/:date", deleteDaySheetByDate);
export default router;