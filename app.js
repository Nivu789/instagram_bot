require("dotenv").config();

const express = require("express");

const connectDB = require("./config/database");

const webhookRoutes = require("./routes/webhook.routes");
const automationRoutes = require("./routes/automation.routes");
const mediaRoutes = require("./routes/media.routes");

const deliveryRoutes = require("./routes/delivery.routes");
const analyticsRoutes = require("./routes/analytics.routes");

const settingsRoutes = require(
  "./routes/settings.routes"
);

const Automation = require("./models/automation.model");
const Delivery = require("./models/delivery.model");

const errorHandler = require("./middlewares/error.middleware");

const authenticateAdmin = require(
  "./middlewares/auth.middleware"
);

const app = express();

const PORT = process.env.PORT || 5000;

app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get("/", (req, res) => {
  res.send("Instagram Automation Server is running");
});

// Routes
app.use("/webhook", webhookRoutes);
app.use(
  "/api/automations",
  authenticateAdmin,
  automationRoutes
);

app.use(
  "/api/media",
  authenticateAdmin,
  mediaRoutes
);

app.use(
  "/api/deliveries",
  authenticateAdmin,
  deliveryRoutes
);

app.use(
  "/api/analytics",
  authenticateAdmin,
  analyticsRoutes
);

app.use(
  "/api/settings",
  authenticateAdmin,
  settingsRoutes
);

// Global error handler
app.use(errorHandler);

const startServer = async () => {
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

startServer().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});

startServer();