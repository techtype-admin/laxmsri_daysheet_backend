import mongoose from "mongoose";

const lineEntrySchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: "" },
    amount: { type: Number, default: 0 },
  },
  { _id: false }
);

const amountWithEntriesSchema = new mongoose.Schema(
  {
    total: { type: Number, default: 0 },
    entries: { type: [lineEntrySchema], default: [] },
  },
  { _id: false }
);

const defaultAmountField = () => ({ total: 0, entries: [] });

const staffOnlinePaymentSchema = new mongoose.Schema(
  {
    staffCode: { type: String, trim: true, default: "" },
    staffName: { type: String, trim: true, default: "" },
    openingBalance: { type: Number, default: 0 },
    inPayments: { type: [lineEntrySchema], default: [] },
    outPayments: { type: [lineEntrySchema], default: [] },
    inGrandTotal: { type: Number, default: 0 },
    outGrandTotal: { type: Number, default: 0 },
    netTotal: { type: Number, default: 0 },
    staffBalance: { type: Number, default: 0 },
  },
  { _id: false }
);

const defaultStaffOnlinePayment = () => ({
  staffCode: "",
  staffName: "",
  openingBalance: 0,
  inPayments: [],
  outPayments: [],
  inGrandTotal: 0,
  outGrandTotal: 0,
  netTotal: 0,
  staffBalance: 0,
});

const daySheetSchema = new mongoose.Schema(
  {
    sheetDate: {
      type: String,
      required: true,
      unique: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    fromDate: { type: String, default: "" },
    toDate: { type: String, default: "" },

    cashPaymentsIn: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
      bank: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    wholeSaleSales: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
      bank: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    retailSales: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
      bank: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    creditSales: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    goodsReturn: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
    },

    cashPaymentsOut: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
      bank: { type: amountWithEntriesSchema, default: defaultAmountField },
      making: { type: amountWithEntriesSchema, default: defaultAmountField },
      cashPurchase: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    cashDeposit: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    expense: {
      generalExp: { type: amountWithEntriesSchema, default: defaultAmountField },
      parcelExp: { type: amountWithEntriesSchema, default: defaultAmountField },
      gst: { type: amountWithEntriesSchema, default: defaultAmountField },
      rent: { type: amountWithEntriesSchema, default: defaultAmountField },
      employeeExp: { type: amountWithEntriesSchema, default: defaultAmountField },
      otherExp: { type: amountWithEntriesSchema, default: defaultAmountField },
    },

    rent: {
      cash: { type: amountWithEntriesSchema, default: defaultAmountField },
      bank: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    owners: {
      slr: { type: amountWithEntriesSchema, default: defaultAmountField },
      ssr: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    purchase: {
      pr: { type: amountWithEntriesSchema, default: defaultAmountField },
      gr: { type: amountWithEntriesSchema, default: defaultAmountField },
    },
    onlinePayments: {
      staff1: {
        type: staffOnlinePaymentSchema,
        default: defaultStaffOnlinePayment,
      },
      staff2: {
        type: staffOnlinePaymentSchema,
        default: defaultStaffOnlinePayment,
      },
      staff3: {
        type: staffOnlinePaymentSchema,
        default: defaultStaffOnlinePayment,
      },
      staff4: {
        type: staffOnlinePaymentSchema,
        default: defaultStaffOnlinePayment,
      },
      staff5: {
        type: staffOnlinePaymentSchema,
        default: defaultStaffOnlinePayment,
      },
    },

    availableCash: { type: Number, default: 0 },
    openingBalance: { type: Number, default: 0 },
    closingBalance: { type: Number, default: 0 },
    denomination: {
      grandTotal: { type: Number, default: 0 },
      breakdown: [
        {
          denomination: Number,
          count: Number,
          total: Number,
        },
      ],
    },
    dayCalculations: {
      openingBalance: { type: Number, default: 0 },
      closingBalance: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
      difference: { type: Number, default: 0 },
      availableCashTotal: { type: Number, default: 0 },
      onlinePaymentsTotal: { type: Number, default: 0 },
      source: { type: String, trim: true, default: "" },
      sourceDate: { type: String, trim: true, default: "" },
    },
    reason: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("DaySheet", daySheetSchema);
