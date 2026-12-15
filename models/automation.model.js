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

    triggerMode: {
      type: String,
      enum: ["keyword", "any"],
      default: "keyword",
      required: true,
    },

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

      // Legacy field for backward compatibility
      message: {
        type: String,
        trim: true,
        default: "",
        maxlength: 1000,
      },

      // NEW: Multiple public reply templates
      messages: {
        type: [
          {
            type: String,
            trim: true,
            minlength: 1,
            maxlength: 1000,
          },
        ],

        default: [],

        validate: {
          validator: function (messages) {
            if (!Array.isArray(messages)) {
              return false;
            }

            if (messages.length > 10) {
              return false;
            }

            return (
              messages.every(
                (message) =>
                  typeof message === "string" &&
                  message.trim().length > 0
              ) &&
              new Set(messages).size === messages.length
            );
          },

          message: "Invalid public reply messages",
        },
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

// Ensure enabled public replies have at least one template.
// Support both legacy and new automations.
automationSchema.pre("validate", function () {
  const publicReply = this.publicReply;

  if (!publicReply?.enabled) {
    return;
  }

  const hasMessages =
    Array.isArray(publicReply.messages) &&
    publicReply.messages.some(
      (message) =>
        typeof message === "string" &&
        message.trim().length > 0
    );

  const hasLegacyMessage =
    typeof publicReply.message === "string" &&
    publicReply.message.trim().length > 0;

  if (!hasMessages && !hasLegacyMessage) {
    this.invalidate(
      "publicReply.messages",
      "Add at least one public reply message"
    );
  }
});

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