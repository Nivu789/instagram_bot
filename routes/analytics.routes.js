const express = require("express");

const {
  getAnalytics,
  getAutomationAnalytics,
  getDailyPerformance,
  getAutomationPerformance,
} = require("../controllers/analytics.controller");

const router = express.Router();

// Overall analytics
router.get("/", getAnalytics);

// Daily performance
router.get("/daily", getDailyPerformance);

// Top-performing automations
router.get(
  "/top-automations",
  getAutomationPerformance
);

// Individual automation analytics
router.get(
  "/:automationId",
  getAutomationAnalytics
);

module.exports = router;