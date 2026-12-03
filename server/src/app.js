import express from "express";
import cors from "cors";
import apiRoutes from "./routes/index.js";
import { handleStripeWebhook } from "./controllers/stripeController.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

const allowedOrigins = new Set([
  process.env.CLIENT_ORIGIN,
  "http://127.0.0.1:5173",
  "http://localhost:5173"
].filter(Boolean));

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(null, true);
  }
}));

// Stripe webhook requires raw request body BEFORE express.json()
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), handleStripeWebhook);

app.use(express.json({ limit: '1mb' }));

app.get("/", (req, res) => {
  res.send("Welcome to FlimHall API!");
});

app.use("/api", apiRoutes);
app.use(errorHandler);

export default app;