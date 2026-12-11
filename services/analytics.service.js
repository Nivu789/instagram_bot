const Delivery = require("../models/delivery.model");
const Automation = require("../models/automation.model");

const SUPPORTED_RANGES = [7, 30, 90];

// Reusable aggregation fields
const countStatus = (field, status) => ({
  $sum: {
    $cond: [
      { $eq: [field, status] },
      1,
      0,
    ],
  },
});

const getAggregationFields = () => ({
  total: { $sum: 1 },

  sent: countStatus("$status", "sent"),

  failed: countStatus("$status", "failed"),

  pending: countStatus("$status", "pending"),

  publicRepliesSent: countStatus(
    "$publicReply.status",
    "sent"
  ),

  publicRepliesFailed: countStatus(
    "$publicReply.status",
    "failed"
  ),
});

// Default statistics
const getEmptyStats = () => ({
  total: 0,
  sent: 0,
  failed: 0,
  pending: 0,
  publicRepliesSent: 0,
  publicRepliesFailed: 0,
});

// Calculate success percentage
const calculateSuccessRate = (sent, failed) => {
  const completed = sent + failed;

  return completed
    ? Number(((sent / completed) * 100).toFixed(2))
    : null;
};

// Calculate UTC date range
const getDateRange = (days) => {
  if (!SUPPORTED_RANGES.includes(days)) {
    throw new Error("Unsupported analytics range");
  }

  const endDate = new Date();

  endDate.setUTCHours(0, 0, 0, 0);
  endDate.setUTCDate(endDate.getUTCDate() + 1);

  const startDate = new Date(endDate);

  startDate.setUTCDate(
    startDate.getUTCDate() - days
  );

  return { startDate, endDate };
};

// 1. Existing delivery statistics
const getDeliveryStats = async (filter) => {
  const [stats] = await Delivery.aggregate([
    {
      $match: filter,
    },
    {
      $group: {
        _id: null,
        ...getAggregationFields(),
      },
    },
    {
      $project: {
        _id: 0,
      },
    },
  ]);

  const result = stats || getEmptyStats();

  return {
    ...result,

    successRate: calculateSuccessRate(
      result.sent,
      result.failed
    ),
  };
};

// 2. Daily analytics
const getDailyAnalytics = async ({
  instagramAccountId,
  days = 7,
}) => {
  const { startDate, endDate } = getDateRange(days);

  const results = await Delivery.aggregate([
    {
      $match: {
        instagramAccountId,

        createdAt: {
          $gte: startDate,
          $lt: endDate,
        },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$createdAt",
            timezone: "UTC",
          },
        },

        ...getAggregationFields(),
      },
    },
    {
      $sort: {
        _id: 1,
      },
    },
  ]);

  const resultMap = new Map(
    results.map((item) => [item._id, item])
  );

  const daily = [];

  const currentDate = new Date(startDate);

  // Fill dates without delivery records
  while (currentDate < endDate) {
    const date = currentDate
      .toISOString()
      .slice(0, 10);

    const record = resultMap.get(date);

    daily.push({
      date,

      total: record?.total ?? 0,

      sent: record?.sent ?? 0,

      failed: record?.failed ?? 0,

      pending: record?.pending ?? 0,

      publicRepliesSent:
        record?.publicRepliesSent ?? 0,

      publicRepliesFailed:
        record?.publicRepliesFailed ?? 0,
    });

    currentDate.setUTCDate(
      currentDate.getUTCDate() + 1
    );
  }

  // Calculate summary from daily records
  const summary = daily.reduce(
    (acc, item) => {
      acc.total += item.total;
      acc.sent += item.sent;
      acc.failed += item.failed;
      acc.pending += item.pending;

      acc.publicRepliesSent +=
        item.publicRepliesSent;

      acc.publicRepliesFailed +=
        item.publicRepliesFailed;

      return acc;
    },
    getEmptyStats()
  );

  return {
    range: {
      days,
      startDate,
      endDate,
      timezone: "UTC",
    },

    summary: {
      ...summary,

      successRate: calculateSuccessRate(
        summary.sent,
        summary.failed
      ),

      publicReplySuccessRate:
        calculateSuccessRate(
          summary.publicRepliesSent,
          summary.publicRepliesFailed
        ),
    },

    daily,
  };
};

// 3. Top-performing automations
const getTopAutomations = async ({
  instagramAccountId,
  days = 7,
  limit = 10,
}) => {
  const { startDate, endDate } = getDateRange(days);

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw new Error("Invalid analytics limit");
  }

  const results = await Delivery.aggregate([
    {
      $match: {
        instagramAccountId,

        createdAt: {
          $gte: startDate,
          $lt: endDate,
        },
      },
    },
    {
      $group: {
        _id: "$automationId",

        ...getAggregationFields(),
      },
    },
    {
      $sort: {
        sent: -1,
        total: -1,
        _id: 1,
      },
    },
    {
      $limit: limit,
    },
    {
      $lookup: {
        from: Automation.collection.name,

        localField: "_id",

        foreignField: "_id",

        as: "automation",
      },
    },
    {
      $unwind: {
        path: "$automation",

        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        _id: 0,

        automationId: "$_id",

        name: {
          $ifNull: [
            "$automation.name",
            "Deleted automation",
          ],
        },

        isActive: {
          $ifNull: [
            "$automation.isActive",
            false,
          ],
        },

        total: 1,
        sent: 1,
        failed: 1,
        pending: 1,
        publicRepliesSent: 1,
        publicRepliesFailed: 1,
      },
    },
  ]);

  return results.map((item) => ({
    ...item,

    successRate: calculateSuccessRate(
      item.sent,
      item.failed
    ),

    publicReplySuccessRate:
      calculateSuccessRate(
        item.publicRepliesSent,
        item.publicRepliesFailed
      ),
  }));
};

module.exports = {
  getDeliveryStats,
  getDailyAnalytics,
  getTopAutomations,
};