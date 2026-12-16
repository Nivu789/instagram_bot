
const mongoose = require("mongoose");

const DEFAULT_FOLLOW_INVITATION =
  "Hey bestie! 💕 I'd love to have you as part of my little community!\n\n" +
  "Follow me for more affordable finds, beauty recommendations and amazing deals. ✨\n\n" +
  "You can continue to your product link below.";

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

    // Follower-aware interactive DM configuration
    followerVerification: {
      enabled: {
        type: Boolean,
        default: false,
      },

      openingMessage: {
        type: String,
        trim: true,
        default:
          "Hey {{username}}! 💗 Thanks for your interest! Tap below to get the product link.",
        maxlength: 640,
      },

      buttonTitle: {
        type: String,
        trim: true,
        default: "Get product link",
        maxlength: 20,
      },

      // NEW: Configurable follow invitation
      followInvitationMessage: {
        type: String,
        trim: true,
        default: DEFAULT_FOLLOW_INVITATION,
        maxlength: 640,
      },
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

      // Multiple public reply templates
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

// Validate public reply configuration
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

// Validate follower verification configuration
automationSchema.pre("validate", function () {
  const config = this.followerVerification;

  if (!config?.enabled) {
    return;
  }

  if (!this.productLink?.trim()) {
    this.invalidate(
      "productLink",
      "Product link is required when follower verification is enabled"
    );
  }

  if (!config.openingMessage?.trim()) {
    this.invalidate(
      "followerVerification.openingMessage",
      "Opening message is required"
    );
  }

  if (!config.buttonTitle?.trim()) {
    this.invalidate(
      "followerVerification.buttonTitle",
      "Button title is required"
    );
  }

  // NEW: Validate follow invitation message
  if (!config.followInvitationMessage?.trim()) {
    this.invalidate(
      "followerVerification.followInvitationMessage",
      "Follow invitation message is required"
    );
  }

  if (
    /\{\{\s*productLink\s*\}\}/.test(
      config.openingMessage || ""
    )
  ) {
    this.invalidate(
      "followerVerification.openingMessage",
      "Use the product link placeholder in the final DM instead"
    );
  }

  // NEW: Invitation currently supports plain text only
  if (
    /\{\{[\s\S]*?\}\}/.test(
      config.followInvitationMessage || ""
    )
  ) {
    this.invalidate(
      "followerVerification.followInvitationMessage",
      "Follow invitation message must not contain template placeholders"
    );
  }

  if (
    !/\{\{\s*productLink\s*\}\}/.test(
      this.message || ""
    )
  ) {
    this.invalidate(
      "message",
      "Final DM must contain the product link placeholder"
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
