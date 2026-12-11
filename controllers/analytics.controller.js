const mongoose = require("mongoose");
const Automation = require("../models/automation.model");

const {
  getDeliveryStats,
  getDailyAnalytics,
  getTopAutomations,
} = require("../services/analytics.service");

const SUPPORTED_RANGES = [7, 30, 90];

// 1. Overall analytics
const getAnalytics = async (req, res, next) => {
  try {
    const filter = {
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,
    };

    const [
      totalAutomations,
      activeAutomations,
      deliveryStats,
    ] = await Promise.all([
      Automation.countDocuments(filter),

      Automation.countDocuments({
        ...filter,
        isActive: true,
      }),

      getDeliveryStats(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        automations: {
          total: totalAutomations,
          active: activeAutomations,
          inactive:
            totalAutomations - activeAutomations,
        },

        deliveries: deliveryStats,
      },
    });
  } catch (error) {
    next(error);
  }
};

// 2. Individual automation analytics
const getAutomationAnalytics = async (
  req,
  res,
  next
) => {
  try {
    const { automationId } = req.params;

    if (
      !mongoose.isObjectIdOrHexString(automationId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid automation ID",
      });
    }

    const instagramAccountId =
      process.env.INSTAGRAM_ACCOUNT_ID;

    const automation = await Automation.findOne({
      _id: automationId,
      instagramAccountId,
    })
      .select("name mediaId isActive")
      .lean();

    if (!automation) {
      return res.status(404).json({
        success: false,
        message: "Automation not found",
      });
    }

    const deliveryStats = await getDeliveryStats({
      instagramAccountId,

      automationId:
        new mongoose.Types.ObjectId(automationId),
    });

    return res.status(200).json({
      success: true,
      data: {
        automation,
        deliveries: deliveryStats,
      },
    });
  } catch (error) {
    next(error);
  }
};

// 3. Daily performance analytics
const getDailyPerformance = async (
  req,
  res,
  next
) => {
  try {
    const days = Number(req.query.days ?? 7);

    if (!SUPPORTED_RANGES.includes(days)) {
      return res.status(400).json({
        success: false,
        message: "Days must be 7, 30 or 90",
      });
    }

    const data = await getDailyAnalytics({
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,

      days,
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

// 4. Top-performing automations
const getAutomationPerformance = async (
  req,
  res,
  next
) => {
  try {
    const days = Number(req.query.days ?? 7);

    const limit = Number(req.query.limit ?? 10);

    if (!SUPPORTED_RANGES.includes(days)) {
      return res.status(400).json({
        success: false,
        message: "Days must be 7, 30 or 90",
      });
    }

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      return res.status(400).json({
        success: false,
        message: "Limit must be between 1 and 50",
      });
    }

    const data = await getTopAutomations({
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,

      days,
      limit,
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAnalytics,
  getAutomationAnalytics,
  getDailyPerformance,
  getAutomationPerformance,
};