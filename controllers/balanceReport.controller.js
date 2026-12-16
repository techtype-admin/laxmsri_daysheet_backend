import mongoose from "mongoose";
import BalanceReport from "../models/balanceReport.model.js";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const getTodayLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const toSafeNumber = (val, fallback = 0) => {
  if (val === undefined || val === null || val === "") return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

const extractAmount = (input, fallback = 0) => {
  if (input && typeof input === "object" && "amount" in input) {
    return toSafeNumber(input.amount, fallback);
  }
  return toSafeNumber(input, fallback);
};

const normalizeReportPayload = (body = {}, existingDoc = null) => {
  const openingBalance =
    body.openingBalance !== undefined
      ? { amount: extractAmount(body.openingBalance, 0) }
      : existingDoc?.openingBalance
        ? { amount: toSafeNumber(existingDoc.openingBalance.amount, 0) }
        : undefined;

  const grandTotal =
    body.grandTotal !== undefined
      ? { amount: extractAmount(body.grandTotal, 0) }
      : { amount: toSafeNumber(existingDoc?.grandTotal?.amount, 0) };

  const closingBalance =
    body.closingBalance !== undefined
      ? { amount: extractAmount(body.closingBalance, 0) }
      : { amount: toSafeNumber(existingDoc?.closingBalance?.amount, 0) };

  const computedDiff = closingBalance.amount - grandTotal.amount;
  const difference =
    body.difference !== undefined
      ? { amount: extractAmount(body.difference, computedDiff) }
      : { amount: computedDiff };

  const payload = {
    grandTotal,
    closingBalance,
    difference,
  };

  if (openingBalance !== undefined) {
    payload.openingBalance = openingBalance;
  }

  return payload;
};

/**
 * GET /api/balance-reports/opening-balance?date=YYYY-MM-DD
 * Fetches opening balance for `date` from the most recent prior BalanceReport.
 */
export const getOpeningBalance = async (req, res) => {
  try {
    const targetDate = String(
      req.query?.date || req.params?.date || getTodayLocalDate()
    ).trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      return res.status(400).json({
        success: false,
        message: "date must be in YYYY-MM-DD format",
      });
    }

    // 1. Check BalanceReport for the targetDate (or most recent report on/before targetDate)
    const reportDoc = await BalanceReport.findOne({
      reportDate: { $lte: targetDate },
    })
      .sort({ reportDate: -1 })
      .lean();

    if (reportDoc) {
      const amount = toSafeNumber(
        reportDoc.openingBalance?.amount ?? reportDoc.openingBalance,
        0
      );
      return res.status(200).json({
        success: true,
        data: {
          date: targetDate,
          openingBalance: amount,
          source: "BalanceReport",
          sourceDate: reportDoc.reportDate,
        },
      });
    }

    // 2. Fallback to previous DaySheet if no BalanceReport exists
    const previousSheet = await DaySheet.findOne({
      sheetDate: { $lt: targetDate },
    })
      .sort({ sheetDate: -1 })
      .lean();

    const sheetOpening = previousSheet
      ? toSafeNumber(previousSheet.closingBalance ?? previousSheet.availableCash, 0)
      : 0;

    return res.status(200).json({
      success: true,
      data: {
        date: targetDate,
        openingBalance: sheetOpening,
        source: previousSheet ? "DaySheet" : "default",
        sourceDate: previousSheet?.sheetDate || null,
      },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err?.message || "Failed to fetch opening balance",
    });
  }
};
/**
 * POST /api/balance-reports
 * Creates or upserts a BalanceReport for a given reportDate (YYYY-MM-DD).
 */
export const saveBalanceReport = async (req, res) => {
  try {
    const reportDate = String(req.body?.reportDate || "").trim();
    if (!DATE_REGEX.test(reportDate)) {
      return res.status(400).json({
        success: false,
        message: "reportDate is required in YYYY-MM-DD format",
      });
    }

    const existing = await BalanceReport.findOne({ reportDate });
    const normalized = normalizeReportPayload(req.body, existing);

    const report = await BalanceReport.findOneAndUpdate(
      { reportDate },
      {
        $set: {
          ...normalized,
          reportDate,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(existing ? 200 : 201).json({
      success: true,
      message: existing
        ? `Balance report updated for ${reportDate}`
        : `Balance report saved for ${reportDate}`,
      data: report,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A balance report for this reportDate already exists",
      });
    }
    if (err?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }
    return res.status(500).json({
      success: false,
      message: err?.message || "Failed to save balance report",
    });
  }
};

/**
 * PUT / PATCH /api/balance-reports/:idOrDate
 * Updates an existing BalanceReport by Mongo ObjectId or YYYY-MM-DD reportDate.
 */
export const updateBalanceReport = async (req, res) => {
  try {
    const { idOrDate } = req.params;
    const isObjectId = mongoose.Types.ObjectId.isValid(idOrDate);
    const isDate = DATE_REGEX.test(idOrDate);

    if (!isObjectId && !isDate) {
      return res.status(400).json({
        success: false,
        message: "Provide a valid report _id or YYYY-MM-DD reportDate",
      });
    }

    const filter = isObjectId ? { _id: idOrDate } : { reportDate: idOrDate };
    const existing = await BalanceReport.findOne(filter);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Balance report not found",
      });
    }

    const nextReportDate =
      req.body?.reportDate !== undefined
        ? String(req.body.reportDate).trim()
        : existing.reportDate;

    if (!DATE_REGEX.test(nextReportDate)) {
      return res.status(400).json({
        success: false,
        message: "reportDate must be in YYYY-MM-DD format",
      });
    }

    const normalized = normalizeReportPayload(req.body, existing);

    const updated = await BalanceReport.findByIdAndUpdate(
      existing._id,
      {
        $set: {
          ...normalized,
          reportDate: nextReportDate,
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    return res.status(200).json({
      success: true,
      message: `Balance report updated for ${updated.reportDate}`,
      data: updated,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Another balance report already uses that reportDate",
      });
    }
    if (err?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }
    return res.status(500).json({
      success: false,
      message: err?.message || "Failed to update balance report",
    });
  }
};