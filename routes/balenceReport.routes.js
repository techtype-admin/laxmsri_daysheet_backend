import {
  getOpeningBalance,
  getBalanceReportByDate,
  saveBalanceReport,
  updateBalanceReport,
} from "../controllers/balanceReport.controller.js";
import express from "express";

const router = express.Router();


router.get("/opening-balance", getOpeningBalance);
router.get("/:date", getBalanceReportByDate);
router.post("/", saveBalanceReport);
router.put("/:idOrDate", updateBalanceReport);
router.patch("/:idOrDate", updateBalanceReport);

export default router;