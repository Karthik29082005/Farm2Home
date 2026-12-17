import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { errorHandler } from "./middleware/errorHandler.js";
import { requireCsrf } from "./middleware/csrf.js";
import "./models/index.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import farmerRoutes, { farmerFarmRoutes } from "./routes/farmerRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import traceabilityRoutes from "./routes/traceabilityRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import customerRoutes from "./routes/customerRoutes.js";
import deliveryRoutes from "./routes/deliveryRoutes.js";
import * as orderController from "./controllers/orderController.js";
import { asyncHandler } from "./utils/asyncHandler.js";
import { HttpError } from "./utils/httpError.js";

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: { directives: {
  imgSrc: ["'self'", "data:", "https://*.tile.openstreetmap.org"],
  scriptSrc: ["'self'", "https://checkout.razorpay.com"],
  frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
  connectSrc: ["'self'", "https://api.razorpay.com"],
  formAction: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
} } }));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new HttpError(403, "Origin is not allowed"));
    },
    credentials: true,
  }),
);
app.use(cookieParser());
// Razorpay signs the exact bytes it sends. Keep this unauthenticated route
// ahead of JSON parsing and CSRF middleware; its HMAC is its authentication.
app.post(
  "/api/v1/payments/razorpay/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  asyncHandler(orderController.razorpayWebhook),
);
app.use(express.json({ limit: "1mb" }));
app.use(requireCsrf);

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

app.get("/api/v1/health", (_request, response) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  response.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? "ok" : "unavailable",
    service: "farm2home-api",
    database: databaseConnected ? "connected" : "disconnected",
  });
});

app.use("/api/v1/auth", authRateLimit, authRoutes);
app.use("/api/v1/admin/auth/login", authRateLimit);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/farmer", farmerRoutes);
app.use("/api/v1/customer", customerRoutes);
app.use("/api/v1/delivery", deliveryRoutes);
app.use("/api/v1/farms", farmerFarmRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1", catalogRoutes);
app.use("/api/v1", traceabilityRoutes);
app.use((request, _response, next) => {
  next(new HttpError(404, `Route not found: ${request.method} ${request.path}`));
});
app.use(errorHandler);

export default app;
