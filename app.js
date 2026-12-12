require("dotenv").config();

const express = require("express");
const helmet = require("helmet");

const connectDB = require("./config/database");

const webhookRoutes = require("./routes/webhook.routes");
const automationRoutes = require("./routes/automation.routes");
const mediaRoutes = require("./routes/media.routes");
const deliveryRoutes = require("./routes/delivery.routes");
const analyticsRoutes = require("./routes/analytics.routes");
const settingsRoutes = require("./routes/settings.routes");

const Automation = require("./models/automation.model");
const Delivery = require("./models/delivery.model");

const errorHandler = require("./middlewares/error.middleware");
const authenticateAdmin = require("./middlewares/auth.middleware");

const app = express();

const PORT = process.env.PORT || 5000;

// Disable Express identification header
app.disable("x-powered-by");

// Security headers
app.use(helmet());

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

// Health endpoint
app.get("/", (req, res) => {
  res.send("Instagram Automation Server is running");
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

app.get("/health", (req, res) => {
  return res.status(200).json({
    success: true,
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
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
};

const startServer = async () => {
  validateEnvironment();

  await connectDB();

  await Promise.all([
    Automation.createIndexes(),
    Delivery.createIndexes(),
  ]);

  console.log("Database indexes initialized");

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer().catch(() => {
  console.error("Server startup failed. Check server configuration.");
  process.exit(1);
});