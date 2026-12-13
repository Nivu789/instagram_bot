const Automation = require("../models/automation.model");

const {
  getInstagramMedia,
} = require("../services/instagram.service");

const getMedia = async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 20);
    const { after } = req.query;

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

    if (after !== undefined && typeof after !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination cursor",
      });
    }

    // 1. Fetch Instagram media
    const response = await getInstagramMedia({
      limit,
      after,
    });

    const media = response.data || [];

    const mediaIds = media.map((item) => item.id);

    // 2. Fetch associated automations
    const automations = await Automation.find({
      instagramAccountId:
        process.env.INSTAGRAM_ACCOUNT_ID,

      mediaId: {
        $in: mediaIds,
      },
    })
      .select("_id mediaId name triggerMode keywords isActive")
      .lean();

    // 3. Create a lookup map
    const automationMap = new Map(
      automations.map((automation) => [
        automation.mediaId,
        {
          ...automation,

          // Backward compatibility
          triggerMode:
            automation.triggerMode ?? "keyword",
        },
      ])
    );

    // 4. Combine media with automation details
    const result = media.map((item) => ({
      ...item,

      automation:
        automationMap.get(item.id) || null,
    }));

    return res.status(200).json({
      success: true,

      data: result,

      pagination: {
        hasNextPage: Boolean(response.paging?.next),

        after: response.paging?.next
          ? response.paging?.cursors?.after || null
          : null,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMedia,
};