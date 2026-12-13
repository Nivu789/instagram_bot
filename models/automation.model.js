const mongoose = require("mongoose");

const automationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100,
    },

    instagramAccountId: {
      type: String,
      required: true,
      immutable: true,
      match: /^\d+$/,
    },

    mediaId: {
      type: String,
      required: true,
      match: /^\d+$/,
      maxlength: 50,
    },

    // NEW: Comment trigger mode
    triggerMode: {
      type: String,
      enum: ["keyword", "any"],
      default: "keyword",
      required: true,
    },

    // UPDATED: Conditional keyword validation
    keywords: {
      type: [
        {
          type: String,
          lowercase: true,
          trim: true,
          minlength: 1,
          maxlength: 100,
        },
      ],

      default: [],
      required: true,

      validate: {
        validator: function (keywords) {
          if (!Array.isArray(keywords)) {
            return false;
          }

          if (keywords.length > 20) {
            return false;
          }

          if (
            this.triggerMode !== "any" &&
            keywords.length === 0
          ) {
            return false;
          }

          return (
            keywords.every(
              (keyword) =>
                typeof keyword === "string" &&
                keyword.trim().length > 0
            ) &&
            new Set(keywords).size === keywords.length
          );
        },

        message: "Invalid automation keywords",
      },
    },

    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },

    productLink: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2048,
    },

    publicReply: {
      enabled: {
        type: Boolean,
        default: false,
      },

      message: {
        type: String,
        trim: true,
        default: "",
        maxlength: 1000,
      },
    },

    isActive: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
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