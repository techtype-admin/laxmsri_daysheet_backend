import mongoose from "mongoose";

const connectDB = async () => {
  const uri = process.env.MONGO_URI;

  if (!uri) {
    console.error("MongoDB connection error: MONGO_URI is not defined.");
    process.exit(1);
  }

  mongoose.connection.on("connected", () => {
    console.log("MongoDB connected.");
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB runtime error:", err.message);
  });

  try {
    await mongoose.connect(uri);
  } catch (error) {
    console.error("Initial MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

export default connectDB;