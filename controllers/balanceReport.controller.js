import mongoose from "mongoose";
import BalanceReport from "../models/balanceReport.model.js";
import DaySheet from "../models/daysheet.model.js";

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

const getPriorClosingBalance = async (beforeDate) => {
  const [prevReport, prevSheet] = await Promise.all([
    BalanceReport.findOne({
      reportDate: { $lt: beforeDate },
    })
      .sort({ reportDate: -1 })
      .lean(),
    DaySheet
      ? DaySheet.findOne({
          sheetDate: { $lt: beforeDate },
        })
          .sort({ sheetDate: -1 })
          .lean()
      : Promise.resolve(null),
  ]);

  const reportDate = prevReport?.reportDate || null;
  const sheetDate = prevSheet?.sheetDate || null;

  if (reportDate && (!sheetDate || reportDate >= sheetDate)) {
    return {
      amount: extractAmount(prevReport.closingBalance, 0),
      source: "BalanceReport",
      sourceDate: reportDate,
    };
  }

  if (sheetDate) {
    return {
      amount: toSafeNumber(prevSheet.closingBalance, 0),
      source: "DaySheet",
      sourceDate: sheetDate,
    };
  }

  return {
    amount: 0,
    source: "default",
    sourceDate: null,
  };
};

const normalizeReportPayload = (
  body = {},
  existingDoc = null,
  prior = { amount: 0, source: "default" }
) => {
  const hasPrior = prior && prior.source !== "default";
  const existingOpening =
    existingDoc?.openingBalance !== undefined
      ? extractAmount(existingDoc.openingBalance, 0)
      : null;

  const openingAmount = hasPrior
    ? toSafeNumber(prior.amount, 0)
    : body.openingBalance !== undefined
      ? extractAmount(body.openingBalance, existingOpening ?? 0)
      : existingOpening !== null
        ? existingOpening
        : 0;

  const grandTotal =
    body.grandTotal !== undefined
      ? { amount: extractAmount(body.grandTotal, 0) }
      : { amount: extractAmount(existingDoc?.grandTotal, 0) };

  const closingBalance =
    body.closingBalance !== undefined
      ? { amount: extractAmount(body.closingBalance, 0) }
      : { amount: extractAmount(existingDoc?.closingBalance, 0) };

  const computedDiff = closingBalance.amount - grandTotal.amount;
  const difference =
    body.difference !== undefined
      ? { amount: extractAmount(body.difference, computedDiff) }
      : { amount: computedDiff };

  return {
    openingBalance: { amount: openingAmount },
    grandTotal,
    closingBalance,
    difference,
  };
};

/**
 * GET /api/reports/opening-balance?date=YYYY-MM-DD
 * Returns the most recent prior day's closingBalance as the openingBalance for `date`.
 */
export const getOpeningBalance = async (req, res) => {
  try {
    const targetDate = String(
      req.query?.date || req.params?.date || getTodayLocalDate()
    ).trim();

    if (!DATE_REGEX.test(targetDate)) {
      return res.status(400).json({
        success: false,
        message: "date must be in YYYY-MM-DD format",
      });
    }

    const prior = await getPriorClosingBalance(targetDate);

    return res.status(200).json({
      success: true,
      openingBalance: prior.amount,
      data: {
        date: targetDate,
        openingBalance: prior.amount,
        source: prior.source,
        sourceDate: prior.sourceDate,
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
 * POST /api/reports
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

    const [existing, prior] = await Promise.all([
      BalanceReport.findOne({ reportDate }),
      getPriorClosingBalance(reportDate),
    ]);

    const normalized = normalizeReportPayload(req.body, existing, prior);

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
 * PUT / PATCH /api/reports/:idOrDate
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

    const prior = await getPriorClosingBalance(nextReportDate);
    const normalized = normalizeReportPayload(req.body, existing, prior);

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