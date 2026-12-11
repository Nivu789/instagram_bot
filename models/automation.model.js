const mongoose = require("mongoose");

const automationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    instagramAccountId: {
      type: String,
      required: true,
    },

    mediaId: {
      type: String,
      required: true,
    },

    keywords: {
      type: [
        {
          type: String,
          lowercase: true,
          trim: true,
        },
      ],
      required: true,
      validate: {
        validator: (keywords) =>
          keywords.length > 0 &&
          keywords.every((keyword) => keyword.length > 0),
        message: "At least one valid keyword is required",
      },
    },

    message: {
      type: String,
      required: true,
      trim: true,
    },

    productLink: {
      type: String,
      trim: true,
      default: "",
    },

    publicReply: {
      enabled: {
        type: Boolean,
        default: false,
      },
      message: {
        type: String,
        default: "",
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

automationSchema.index(
  {
    instagramAccountId: 1,
    mediaId: 1,
  },
  {
    unique: true,
  }
);

module.exports = mongoose.model(
  "Automation",
  automationSchema
);