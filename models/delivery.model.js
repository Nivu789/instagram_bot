const mongoose = require("mongoose");

const deliverySchema = new mongoose.Schema(
    {
        automationId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Automation",
            required: true,
        },

        instagramAccountId: {
            type: String,
            required: true,
        },

        commentId: {
            type: String,
            required: true,
        },

        mediaId: {
            type: String,
            required: true,
        },

        recipientId: {
            type: String,
            required: true,
        },

        messageId: {
            type: String,
            default: null,
        },

        status: {
            type: String,
            enum: ["pending", "sent", "failed"],
            default: "pending",
        },

        error: {
            type: String,
            default: null,
        },

        sentAt: {
            type: Date,
            default: null,
        },

        publicReply: {
            status: {
                type: String,
                enum: ["skipped", "pending", "sent", "failed"],
                default: "skipped",
            },

            // NEW: Original selected reply template
            template: {
                type: String,
                default: null,
                maxlength: 1000,
            },

            // NEW: Final rendered public reply
            message: {
                type: String,
                default: null,
                maxlength: 1000,
            },

            replyId: {
                type: String,
                default: null,
            },

            error: {
                type: String,
                default: null,
            },

            sentAt: {
                type: Date,
                default: null,
            },
        },
    },
    {
        timestamps: true,
    }
);

// Prevent duplicate processing of Instagram comments
deliverySchema.index(
    {
        instagramAccountId: 1,
        commentId: 1,
    },
    {
        unique: true,
    }
);

// Automation-specific analytics
deliverySchema.index({
    automationId: 1,
    status: 1,
    createdAt: -1,
});

// Account-specific delivery history
deliverySchema.index({
    instagramAccountId: 1,
    createdAt: -1,
    _id: -1,
});

// Account-specific delivery status filtering
deliverySchema.index({
    instagramAccountId: 1,
    status: 1,
    createdAt: -1,
    _id: -1,
});

module.exports = mongoose.model(
    "Delivery",
    deliverySchema
);