

import { EventEmitter } from "node:events";
import DaySheet from "../models/daysheet.model.js";

const daySheetEvents = new EventEmitter();
const STAFF_KEYS = ["staff1", "staff2", "staff3", "staff4", "staff5"];

const toNum = (val) => {
  const parsed = parseFloat(val);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getISTDateString = (input) => {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const dateObj = input ? new Date(input) : new Date();
  if (Number.isNaN(dateObj.getTime())) return null;

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dateObj);
};

const getMonthKey = (dateStr) => {
  const d = typeof dateStr === "string" ? dateStr.trim().slice(0, 10) : "";
  return d.length >= 7 ? d.slice(0, 7) : "";
};

const normalizeEntries = (entries) => {
  if (!Array.isArray(entries)) return [];
  return entries.map((row) => ({
    name: typeof row?.name === "string" ? row.name.trim() : "",
    amount: toNum(row?.amount),
  }));
};

const normalizeAmountField = (fieldData) => {
  if (fieldData && typeof fieldData === "object" && !Array.isArray(fieldData)) {
    const entries = normalizeEntries(fieldData.entries);
    const hasEntries = entries.length > 0;
    const entriesSum = entries.reduce((sum, r) => sum + toNum(r.amount), 0);
    const total = hasEntries ? entriesSum : toNum(fieldData.total);
    return { total, entries };
  }
  return { total: toNum(fieldData), entries: [] };
};

// staffBalance = openingBalance + inGrandTotal - outGrandTotal
const computeStaffBalance = (openingBalance, inGrandTotal, outGrandTotal) =>
  toNum(openingBalance) + toNum(inGrandTotal) - toNum(outGrandTotal);

const normalizeStaffPayment = (staffData, carriedMeta = {}) => {
  const inPayments = normalizeEntries(staffData?.inPayments);
  const outPayments = normalizeEntries(staffData?.outPayments);
  const inGrandTotal =
    inPayments.length > 0
      ? inPayments.reduce((sum, r) => sum + toNum(r.amount), 0)
      : toNum(staffData?.inGrandTotal);
  const outGrandTotal =
    outPayments.length > 0
      ? outPayments.reduce((sum, r) => sum + toNum(r.amount), 0)
      : toNum(staffData?.outGrandTotal);

  const openingBalance = toNum(carriedMeta.openingBalance ?? 0);
  const staffBalance = computeStaffBalance(
    openingBalance,
    inGrandTotal,
    outGrandTotal
  );

  const incomingCode =
    typeof staffData?.staffCode === "string" ? staffData.staffCode.trim() : "";
  const incomingName =
    typeof staffData?.staffName === "string" ? staffData.staffName.trim() : "";

  return {
    staffCode: incomingCode || carriedMeta.staffCode || "",
    staffName: incomingName || carriedMeta.staffName || "",
    openingBalance,
    inPayments,
    outPayments,
    inGrandTotal,
    outGrandTotal,
    netTotal: staffBalance,
    staffBalance,
  };
};

// Rotates staff openingBalance (= prevOpening + prevIn - prevOut), staffName, and staffCode
// within the same calendar month (resets on a new month).
const getStaffCarryForwardFromPrev = (previousSheet, currentSheetDate = "") => {
  const metaByStaff = {};
  const isSameMonth =
    !currentSheetDate ||
    !previousSheet?.sheetDate ||
    getMonthKey(previousSheet.sheetDate) === getMonthKey(currentSheetDate);

  for (const key of STAFF_KEYS) {
    const prevStaff = previousSheet?.onlinePayments?.[key];
    if (!prevStaff || !isSameMonth) {
      metaByStaff[key] = {
        openingBalance: 0,
        staffName: "",
        staffCode: "",
      };
      continue;
    }

    const prevOpening = toNum(prevStaff.openingBalance);
    const prevIn = Array.isArray(prevStaff.inPayments)
      ? prevStaff.inPayments.reduce((sum, r) => sum + toNum(r?.amount), 0)
      : toNum(prevStaff.inGrandTotal);
    const prevOut = Array.isArray(prevStaff.outPayments)
      ? prevStaff.outPayments.reduce((sum, r) => sum + toNum(r?.amount), 0)
      : toNum(prevStaff.outGrandTotal);

    const nextOpening = computeStaffBalance(prevOpening, prevIn, prevOut);

    metaByStaff[key] = {
      openingBalance: nextOpening,
      staffName:
        typeof prevStaff.staffName === "string" ? prevStaff.staffName.trim() : "",
      staffCode:
        typeof prevStaff.staffCode === "string" ? prevStaff.staffCode.trim() : "",
    };
  }
  return metaByStaff;
};

const applyStaffCarryForward = (onlinePayments = {}, staffCarryMap = {}) => {
  const next = {};
  for (const key of STAFF_KEYS) {
    next[key] = normalizeStaffPayment(
      onlinePayments[key],
      staffCarryMap[key] || {}
    );
  }
  return next;
};

const normalizeDenomination = (denomData) => {
  const breakdown = Array.isArray(denomData?.breakdown)
    ? denomData.breakdown.map((item) => {
        const denomination = toNum(item?.denomination);
        const count = Math.max(0, Math.floor(toNum(item?.count)));
        return {
          denomination,
          count,
          total: denomination * count,
        };
      })
    : [];

  const grandTotal = breakdown.reduce((sum, item) => sum + toNum(item.total), 0);
  return { grandTotal, breakdown };
};

const computeSheetClosingBalance = (sheet, openingBalance) => {
  const inflows =
    toNum(openingBalance) +
    toNum(sheet.cashPaymentsIn?.cash?.total) +
    toNum(sheet.wholeSaleSales?.cash?.total) +
    toNum(sheet.retailSales?.cash?.total);

  const outflows =
    toNum(sheet.cashPaymentsOut?.cash?.total) +
    toNum(sheet.cashPaymentsOut?.making?.total) +
    toNum(sheet.cashPaymentsOut?.cashPurchase?.total) +
    toNum(sheet.cashDeposit?.cash?.total) +
    toNum(sheet.expense?.generalExp?.total) +
    toNum(sheet.expense?.parcelExp?.total) +
    toNum(sheet.rent?.cash?.total) +
    toNum(sheet.expense?.employeeExp?.total) +
    toNum(sheet.expense?.otherExp?.total);

  return inflows - outflows;
};

const recalculateForwardSheets = async (afterDate, startingSheet) => {
  const laterSheets = await DaySheet.find({
    sheetDate: { $gt: afterDate },
  }).sort({ sheetDate: 1 });

  let runningOpening = toNum(startingSheet?.closingBalance);
  let prevDoc = startingSheet;

  for (const doc of laterSheets) {
    const runningStaffCarry = getStaffCarryForwardFromPrev(
      prevDoc,
      doc.sheetDate
    );
    const nextClosing = computeSheetClosingBalance(doc, runningOpening);
    doc.openingBalance = runningOpening;
    doc.closingBalance = nextClosing;
    doc.onlinePayments = applyStaffCarryForward(
      doc.onlinePayments,
      runningStaffCarry
    );
    await doc.save();

    daySheetEvents.emit("change", {
      type: "upsert",
      sheetDate: doc.sheetDate,
      data: doc,
    });

    runningOpening = nextClosing;
    prevDoc = doc;
  }
};

const buildDaySheetPayload = (body = {}, staffCarryMap = {}) => {
  const sheetDate = getISTDateString(body.sheetDate || body.fromDate);
  if (!sheetDate) {
    return { error: "Valid sheetDate or fromDate (YYYY-MM-DD) is required" };
  }

  const cashPaymentsIn = {
    cash: normalizeAmountField(body.cashPaymentsIn?.cash),
    bank: normalizeAmountField(body.cashPaymentsIn?.bank),
  };

  const wholeSaleSales = {
    cash: normalizeAmountField(body.wholeSaleSales?.cash),
    bank: normalizeAmountField(body.wholeSaleSales?.bank),
  };

  const retailSales = {
    cash: normalizeAmountField(body.retailSales?.cash),
    bank: normalizeAmountField(body.retailSales?.bank),
  };

  const creditSales = {
    cash: normalizeAmountField(body.creditSales?.cash),
  };

  const goodsReturn = {
    cash: normalizeAmountField(body.goodsReturn?.cash),
  };

  const cashPaymentsOut = {
    cash: normalizeAmountField(body.cashPaymentsOut?.cash),
    bank: normalizeAmountField(body.cashPaymentsOut?.bank),
    making: normalizeAmountField(body.cashPaymentsOut?.making),
    cashPurchase: normalizeAmountField(body.cashPaymentsOut?.cashPurchase),
  };

  const cashDeposit = {
    cash: normalizeAmountField(body.cashDeposit?.cash),
  };

  const expense = {
    generalExp: normalizeAmountField(body.expense?.generalExp),
    parcelExp: normalizeAmountField(body.expense?.parcelExp),
    gst: normalizeAmountField(body.expense?.gst),
    rent: normalizeAmountField(body.expense?.rent),
    employeeExp: normalizeAmountField(body.expense?.employeeExp),
    otherExp: normalizeAmountField(body.expense?.otherExp),
  };

  const rent = {
    cash: normalizeAmountField(body.rent?.cash),
    bank: normalizeAmountField(body.rent?.bank),
  };

  const owners = {
    slr: normalizeAmountField(body.owners?.slr),
    ssr: normalizeAmountField(body.owners?.ssr),
  };

  const purchase = {
    pr: normalizeAmountField(body.purchase?.pr),
    gr: normalizeAmountField(body.purchase?.gr),
  };

  const onlinePayments = applyStaffCarryForward(
    body.onlinePayments,
    staffCarryMap
  );

  const cashOutTotal =
    cashPaymentsOut.cash.total +
    cashPaymentsOut.making.total +
    cashPaymentsOut.cashPurchase.total +
    cashDeposit.cash.total;

  const expenseTotal =
    expense.generalExp.total +
    expense.parcelExp.total +
    expense.gst.total +
    expense.rent.total +
    expense.employeeExp.total +
    expense.otherExp.total;

  const availableCash =
    cashPaymentsIn.cash.total +
    wholeSaleSales.cash.total +
    retailSales.cash.total +
    creditSales.cash.total -
    goodsReturn.cash.total -
    cashOutTotal -
    expenseTotal;

  const denomination = normalizeDenomination(body.denomination);

  return {
    data: {
      sheetDate,
      fromDate: body.fromDate || sheetDate,
      toDate: body.toDate || sheetDate,
      cashPaymentsIn,
      wholeSaleSales,
      retailSales,
      creditSales,
      goodsReturn,
      cashPaymentsOut,
      cashDeposit,
      expense,
      rent,
      owners,
      purchase,
      onlinePayments,
      availableCash,
      denomination,
    },
  };
};

export const streamDaySheets = (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const onSheetChange = (payload) => {
    res.write(`event: daysheet-updated\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  daySheetEvents.on("change", onSheetChange);

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    daySheetEvents.off("change", onSheetChange);
    res.end();
  });
};

export const upsertDaySheet = async (req, res) => {
  try {
    const sheetDate = getISTDateString(req.body?.sheetDate || req.body?.fromDate);
    if (!sheetDate) {
      return res
        .status(400)
        .json({ message: "Valid sheetDate or fromDate (YYYY-MM-DD) is required" });
    }

    const previousSheet = await DaySheet.findOne({
      sheetDate: { $lt: sheetDate },
    })
      .sort({ sheetDate: -1 })
      .lean();

    const staffCarryMap = getStaffCarryForwardFromPrev(
      previousSheet,
      sheetDate
    );
    const { data, error } = buildDaySheetPayload(req.body, staffCarryMap);
    if (error) {
      return res.status(400).json({ message: error });
    }

    const openingBalance = previousSheet
      ? toNum(previousSheet.closingBalance ?? previousSheet.availableCash)
      : 0;

    const closingBalance = computeSheetClosingBalance(data, openingBalance);

    const payloadToSave = {
      ...data,
      openingBalance,
      closingBalance,
    };

    const savedSheet = await DaySheet.findOneAndUpdate(
      { sheetDate: data.sheetDate },
      { $set: payloadToSave },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    await recalculateForwardSheets(savedSheet.sheetDate, savedSheet);

    daySheetEvents.emit("change", {
      type: "upsert",
      sheetDate: savedSheet.sheetDate,
      data: savedSheet,
    });

    return res.status(200).json({
      message: `DaySheet saved for ${data.sheetDate}`,
      data: savedSheet,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: "Only one DaySheet document is allowed per day",
      });
    }
    return res.status(500).json({ message: err.message });
  }
};

export const getDaySheetByDate = async (req, res) => {
  try {
    const sheetDate = getISTDateString(req.params.date);
    if (!sheetDate) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    const sheet = await DaySheet.findOne({ sheetDate });
    if (!sheet) {
      return res
        .status(404)
        .json({ message: "No DaySheet found for this date" });
    }

    return res.status(200).json({ data: sheet });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

export const getDaySheets = async (req, res) => {
  try {
    const { from, to } = req.query;
    const filter = {};

    if (from || to) {
      filter.sheetDate = {};
      if (from) {
        const fromDate = getISTDateString(from);
        if (!fromDate) {
          return res.status(400).json({ message: "Invalid 'from' date" });
        }
        filter.sheetDate.$gte = fromDate;
      }
      if (to) {
        const toDate = getISTDateString(to);
        if (!toDate) {
          return res.status(400).json({ message: "Invalid 'to' date" });
        }
        filter.sheetDate.$lte = toDate;
      }
    }

    const sheets = await DaySheet.find(filter).sort({ sheetDate: -1 });
    return res.status(200).json({ data: sheets });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

export const deleteDaySheetByDate = async (req, res) => {
  try {
    const sheetDate = getISTDateString(req.params.date);
    if (!sheetDate) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    const deleted = await DaySheet.findOneAndDelete({ sheetDate });
    if (!deleted) {
      return res
        .status(404)
        .json({ message: "No DaySheet found for this date" });
    }

    const previousSheet = await DaySheet.findOne({
      sheetDate: { $lt: sheetDate },
    })
      .sort({ sheetDate: -1 })
      .lean();

    const fallbackClosing = previousSheet
      ? toNum(previousSheet.closingBalance ?? previousSheet.availableCash)
      : 0;

    await recalculateForwardSheets(sheetDate, {
      ...(previousSheet || {}),
      closingBalance: fallbackClosing,
    });

    daySheetEvents.emit("change", {
      type: "delete",
      sheetDate,
      data: null,
    });

    return res.status(200).json({
      message: `DaySheet deleted for ${sheetDate}`,
      data: deleted,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};
