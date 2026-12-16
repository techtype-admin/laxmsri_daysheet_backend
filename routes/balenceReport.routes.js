import express from "express";
import {
  getOpeningBalance,
  saveBalanceReport,
  updateBalanceReport,
} from "../controllers/balanceReport.controller.js";

const router = express.Router();

router.get("/opening-balance", getOpeningBalance);
router.post("/", saveBalanceReport);
router.put("/:idOrDate", updateBalanceReport);
router.patch("/:idOrDate", updateBalanceReport);

export default router;