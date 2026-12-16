
import express from "express";
import morgan from "morgan";
import dotenv from "dotenv";
import cors from "cors";

import connectDB from "./config/db.js";
import daysheetRoutes from "./routes/daysheet.routes.js";
import balenceReportRoutes from "./routes/balenceReport.routes.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Allowed frontend origins
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "https://laxmsridaysheetfrontend.vercel.app",
  "https://laxmsri-daysheet-backend.onrender.com"
];

// CORS configuration
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.error("Blocked CORS origin:", origin);
    return callback(new Error("Not allowed by CORS"));
  },

  credentials: true,

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  // Reflect requested headers, including custom authentication headers.
  allowedHeaders: undefined,

  optionsSuccessStatus: 204,
};

// CORS MUST run before routes
app.use(cors(corsOptions));

// Explicit preflight handling
app.options(/.*/, cors(corsOptions));

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));

// Health check
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Laxmsri Daysheet Backend API is running",
  });
});

// API routes
app.use("/api/daysheets", daysheetRoutes);
app.use("/api/reports", balenceReportRoutes);

// Start server after database connection
const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log("Allowed frontend:", allowedOrigins);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();

export default app;
