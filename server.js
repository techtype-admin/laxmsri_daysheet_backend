import express from "express";
import morgan from "morgan";
import dotenv from "dotenv";
import cors from "cors";
import connectDB from "./config/db.js";
import daysheetRoutes from "./routes/daysheet.routes.js";
import balenceReportRoutes from "./routes/balenceReport.routes.js";

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

const allowedOrigins = [
"http://localhost:5173",
  "http://localhost:3000",
  "https://laxmsri-daysheet-backend.onrender.com",
  "https://laxmsridaysheetfrontend.vercel.app",
];

app.use(
  cors({
    origin: function (origin, callback) {
      // allow requests with no origin (like mobile apps or curl)
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/daysheets", daysheetRoutes);
app.use("/api/reports", balenceReportRoutes);

app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
  connectDB();
});