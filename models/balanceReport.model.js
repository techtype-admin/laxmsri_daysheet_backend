import mongoose from "mongoose";

const amountSchema = new mongoose.Schema(
  {
    amount: { type: Number, default: 0 },
  },
  { _id: true }
);

const defaultAmount = () => ({ amount: 0 });

const balanceReportSchema = new mongoose.Schema(
  {
    openingBalance: { type: amountSchema },
    grandTotal: { type: amountSchema, default: defaultAmount },
    closingBalance: { type: amountSchema, default: defaultAmount },
    difference: { type: amountSchema, default: defaultAmount },
    reportDate: {
      type: String,
      required: true,
      unique: true,
      index: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("BalanceReport", balanceReportSchema);