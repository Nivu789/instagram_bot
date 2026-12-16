
const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
    {
        instagramAccountId: {
            type: String,
            required: true,
        },

        recipientId: {
            type: String,
            required: true,
        },

        automationId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Automation",
            required: true,
        },

        deliveryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Delivery",
            required: true,
            unique: true,
        },

        commentId: {
            type: String,
            required: true,
        },

        username: {
            type: String,
            default: null,
        },

        productLink: {
            type: String,
            required: true,
            maxlength: 2048,
        },

        linkMessage: {
            type: String,
            required: true,
            maxlength: 1000,
        },

        status: {
            type: String,
            enum: [
                "awaiting_interaction",
                "processing",
                "awaiting_link_confirmation",
                "completed",
                "failed",
                "expired",
            ],
            default: "awaiting_interaction",
        },

        isFollowing: {
            type: Boolean,
            default: null,
        },

        followerCheckedAt: {
            type: Date,
            default: null,
        },

        // NEW: Follower status before invitation
        initialFollowerStatus: {
            type: Boolean,
            default: null,
        },

        // NEW: Follow invitation message ID
        followInvitationMessageId: {
            type: String,
            default: null,
        },

        // NEW: Follow invitation delivery timestamp
        followInvitationSentAt: {
            type: Date,
            default: null,
        },

        // NEW: Actual follow invitation message
        followInvitationMessage: {
            type: String,
            maxlength: 640,
            default: null,
        },

        lastInteractionAt: {
            type: Date,
            default: null,
        },

        processingStartedAt: {
            type: Date,
            default: null,
        },

        linkMessageId: {
            type: String,
            default: null,
        },

        linkSentAt: {
            type: Date,
            default: null,
        },

        error: {
            type: String,
            default: null,
        },

        expiresAt: {
            type: Date,
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

// Find conversations by account, recipient and status
conversationSchema.index({
    instagramAccountId: 1,
    recipientId: 1,
    status: 1,
});

// Retrieve automation-specific conversations
conversationSchema.index({
    instagramAccountId: 1,
    automationId: 1,
    createdAt: -1,
});

// NEW: Optimize interrupted conversation recovery
conversationSchema.index({
    instagramAccountId: 1,
    status: 1,
    processingStartedAt: 1,
});

// Automatically remove expired conversations
conversationSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
    "Conversation",
    conversationSchema
);
