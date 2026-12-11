const mongoose = require("mongoose");
const Delivery = require("../models/delivery.model");

const getDeliveries = async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);

    const { status, automationId, mediaId } = req.query;

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters",
      });
    }

    const filter = {
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,
    };

    if (status !== undefined) {
      if (!["pending", "sent", "failed"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid delivery status",
        });
      }

      filter.status = status;
    }

    if (automationId !== undefined) {
      if (
        !mongoose.isObjectIdOrHexString(automationId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid automation ID",
        });
      }

      filter.automationId = automationId;
    }

    if (mediaId !== undefined) {
      if (typeof mediaId !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid media ID",
        });
      }

      filter.mediaId = mediaId;
    }

    const [deliveries, total] = await Promise.all([
      Delivery.find(filter)
        .populate("automationId", "name")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Delivery.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: deliveries,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getDelivery = async (req, res, next) => {
  try {
    const delivery = await Delivery.findOne({
      _id: req.params.id,
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,
    })
      .populate("automationId", "name")
      .lean();

    if (!delivery) {
      return res.status(404).json({
        success: false,
        message: "Delivery not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: delivery,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDeliveries,
  getDelivery,
};