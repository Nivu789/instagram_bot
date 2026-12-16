
require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const mongoose = require("mongoose");

const connectDB = require("./config/database");

const webhookRoutes = require("./routes/webhook.routes");
const automationRoutes = require("./routes/automation.routes");
const mediaRoutes = require("./routes/media.routes");
const deliveryRoutes = require("./routes/delivery.routes");
const analyticsRoutes = require("./routes/analytics.routes");
const settingsRoutes = require("./routes/settings.routes");

const Automation = require("./models/automation.model");
const Delivery = require("./models/delivery.model");

// NEW: Conversation model
const Conversation = require("./models/conversation.model");

const errorHandler = require("./middlewares/error.middleware");
const authenticateAdmin = require("./middlewares/auth.middleware");

const {
  startDeliveryWorker,
  stopDeliveryWorker,
} = require("./workers/delivery.worker");

const app = express();

const PORT = process.env.PORT || 5000;

let server = null;
let isShuttingDown = false;

const SHUTDOWN_TIMEOUT_MS = 25000;

// Disable Express identification header
app.disable("x-powered-by");

// Security headers
app.use(helmet());

// Reject new requests during shutdown
app.use((req, res, next) => {
  if (isShuttingDown) {
    return res.status(503).json({
      success: false,
      message: "Server is shutting down",
    });
  }

  next();
});

// Webhook body parser
// Preserve the original body for Meta signature verification
app.use(
  "/webhook",
  express.json({
    limit: "1mb",
    inflate: false,
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  }),
  webhookRoutes
);

// Authenticate API requests before parsing their bodies
app.use(
  "/api",
  authenticateAdmin,
  express.json({
    limit: "100kb",
  })
);

// Prevent caching of private API responses
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// Root endpoint
app.get("/", (req, res) => {
  res.send("Instagram Automation Server is running");
});

// Health endpoint
app.get("/health", (req, res) => {
  const databaseConnected =
    mongoose.connection.readyState === 1;

  return res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    status: databaseConnected ? "healthy" : "unhealthy",
    database: databaseConnected
      ? "connected"
      : "disconnected",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Protected API routes
app.use("/api/automations", automationRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/deliveries", deliveryRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/settings", settingsRoutes);

// Handle unknown endpoints
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: "Endpoint not found",
  });
});

// Global error handler
app.use(errorHandler);

// Validate required environment variables
const validateEnvironment = () => {
  const requiredVariables = [
    "MONGODB_URI",
    "ADMIN_API_KEY",
    "INSTAGRAM_ACCESS_TOKEN",
    "INSTAGRAM_ACCOUNT_ID",
    "INSTAGRAM_APP_SECRET",
    "INSTAGRAM_VERIFY_TOKEN",
    "INSTAGRAM_APP_ID",
    "GRAPH_API_URL",
    "GRAPH_API_VERSION",
  ];

  const missingVariables = requiredVariables.filter(
    (key) => !process.env[key]?.trim()
  );

  if (missingVariables.length > 0) {
    throw new Error(
      `Missing environment variables: ${missingVariables.join(", ")}`
    );
  }

  if (!/^\d{1,50}$/.test(process.env.INSTAGRAM_ACCOUNT_ID)) {
    throw new Error("Invalid INSTAGRAM_ACCOUNT_ID");
  }
};

// Stop accepting HTTP connections
const closeHTTPServer = async () => {
  if (!server || !server.listening) {
    return;
  }

  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });

    // Close idle keep-alive connections where supported
    server.closeIdleConnections?.();
  });

  console.log("HTTP server stopped");
};

// Graceful shutdown
const shutdown = async (signal) => {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log("Graceful shutdown initiated", {
    signal,
  });

  // Prevent shutdown from hanging indefinitely
  const forceShutdownTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  forceShutdownTimer.unref();

  try {
    // Stop accepting requests and claiming new jobs
    // Wait for currently running worker operations
    await Promise.all([
      closeHTTPServer(),
      stopDeliveryWorker(),
    ]);

    // Disconnect MongoDB only after worker stops
    await mongoose.disconnect();

    console.log("MongoDB disconnected");
    console.log("Graceful shutdown completed");

    clearTimeout(forceShutdownTimer);

    process.exit(0);
  } catch (error) {
    console.error("Graceful shutdown failed", {
      name: error.name,
    });

    clearTimeout(forceShutdownTimer);

    process.exit(1);
  }
};

// Handle termination signals
process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

// Start application
const startServer = async () => {
  validateEnvironment();

  await connectDB();

  if (isShuttingDown) {
    return;
  }

  // Initialize all required database indexes
  await Promise.all([
    Automation.createIndexes(),
    Delivery.createIndexes(),

    // NEW: Initialize conversation indexes
    Conversation.createIndexes(),
  ]);

  console.log("Database indexes initialized");

  if (isShuttingDown) {
    return;
  }

  // Start HTTP server
  await new Promise((resolve, reject) => {
    server = app.listen(PORT);

    server.once("error", reject);
    server.once("listening", resolve);
  });

  console.log(`Server running on port ${PORT}`);

  if (isShuttingDown) {
    return;
  }

  // Start worker only after database and indexes are ready
  startDeliveryWorker();
};

// Initialize application
startServer().catch(async (error) => {
  console.error("Server startup failed", {
    name: error.name,
    code: error.code,
  });

  try {
    await stopDeliveryWorker();
    await closeHTTPServer();
    await mongoose.disconnect();
  } catch (cleanupError) {
    console.error("Startup cleanup failed", {
      name: cleanupError.name,
    });
  }

  process.exit(1);
});
