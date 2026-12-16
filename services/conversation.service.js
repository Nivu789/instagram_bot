
const mongoose = require("mongoose");

const Conversation = require("../models/conversation.model");
const Automation = require("../models/automation.model");

const {
    getInstagramUserProfile,
    getInstagramProfile,
    sendDirectMessage,
    sendDirectMessageWithButton,
} = require("./instagram.service");

const {
    getSafeMetaError,
} = require("../utils/meta-error");

const PAYLOAD_PREFIX = "INSTAFLOW_GET_LINK:";

const CONTINUE_PAYLOAD_PREFIX =
    "INSTAFLOW_CONTINUE_LINK:";

const CONVERSATION_RETENTION_MS =
    7 * 24 * 60 * 60 * 1000;

const MESSAGING_WINDOW_MS =
    24 * 60 * 60 * 1000;

const DEFAULT_FOLLOW_INVITATION =
    "Hey bestie! 💕 I'd love to have you as part of my little community!\n\n" +
    "Follow me for more affordable finds, beauty recommendations and amazing deals. ✨\n\n" +
    "You can continue to your product link below.";

// Create a conversation for a scheduled delivery
const createConversation = async (delivery, automation) => {
    const productLink = automation.productLink?.trim();

    if (!productLink) {
        throw new Error("Product link is missing");
    }

    if (!delivery.dmMessage?.trim()) {
        throw new Error("Link message is missing");
    }

    const conversation = await Conversation.findOneAndUpdate(
        {
            deliveryId: delivery._id,
        },
        {
            $setOnInsert: {
                instagramAccountId:
                    delivery.instagramAccountId,

                recipientId: delivery.recipientId,
                automationId: automation._id,
                deliveryId: delivery._id,
                commentId: delivery.commentId,

                username: delivery.username || null,

                productLink,
                linkMessage: delivery.dmMessage,

                status: "awaiting_interaction",

                expiresAt: new Date(
                    Date.now() + CONVERSATION_RETENTION_MS
                ),
            },
        },
        {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        }
    );

    return conversation;
};

// Generate the opening button payload
const getConversationPayload = (conversationId) => {
    return `${PAYLOAD_PREFIX}${conversationId}`;
};

// Generate the continue button payload
const getContinuePayload = (conversationId) => {
    return `${CONTINUE_PAYLOAD_PREFIX}${conversationId}`;
};

// Identify supported conversation postbacks
const isConversationPayload = (payload) => {
    return (
        typeof payload === "string" &&
        (
            payload.startsWith(PAYLOAD_PREFIX) ||
            payload.startsWith(CONTINUE_PAYLOAD_PREFIX)
        )
    );
};

// Extract the conversation ID and interaction type
const parseConversationPayload = (payload) => {
    if (!isConversationPayload(payload)) {
        return null;
    }

    const isContinue = payload.startsWith(
        CONTINUE_PAYLOAD_PREFIX
    );

    const prefix = isContinue
        ? CONTINUE_PAYLOAD_PREFIX
        : PAYLOAD_PREFIX;

    const conversationId = payload.slice(
        prefix.length
    );

    if (
        !mongoose.isObjectIdOrHexString(conversationId)
    ) {
        return null;
    }

    return {
        conversationId,
        action: isContinue
            ? "continue_link"
            : "get_link",
    };
};

// Retrieve the user's current follower status
const checkFollowerStatus = async (recipientId) => {
    try {
        const profile =
            await getInstagramUserProfile(recipientId);

        if (
            typeof profile?.is_user_follow_business ===
            "boolean"
        ) {
            return {
                isFollowing:
                    profile.is_user_follow_business,

                followerCheckedAt: new Date(),
            };
        }
    } catch (error) {
        console.warn("Follower verification failed", {
            error: getSafeMetaError(error),
        });
    }

    return {
        isFollowing: null,
        followerCheckedAt: null,
    };
};

// Check whether the messaging window is still valid
const isMessagingWindowValid = (timestamp) => {
    const now = Date.now();

    return (
        Number.isFinite(timestamp) &&
        timestamp > 0 &&
        timestamp <= now &&
        now - timestamp < MESSAGING_WINDOW_MS
    );
};

// Construct a conversation identity filter
const getConversationFilter = (conversation) => ({
    _id: conversation._id,

    instagramAccountId:
        conversation.instagramAccountId,

    recipientId: conversation.recipientId,
});

// Construct a processing claim filter
const getClaimFilter = (conversation) => ({
    ...getConversationFilter(conversation),

    status: "processing",

    processingStartedAt:
        conversation.processingStartedAt,
});

// Update only the currently claimed conversation
const updateClaimedConversation = async (
    claimFilter,
    fields
) => {
    const result = await Conversation.updateOne(
        claimFilter,
        {
            $set: fields,
        }
    );

    if (result.matchedCount !== 1) {
        throw new Error(
            "Conversation processing claim was lost"
        );
    }
};

// Validate a successful Meta message response
const validateMessageResponse = (response) => {
    if (
        typeof response?.message_id !== "string" ||
        !response.message_id.trim()
    ) {
        throw new Error(
            "Message delivery outcome is unconfirmed"
        );
    }
};

// Retrieve the connected creator's Instagram profile URL
const getCreatorProfileUrl = async (
    instagramAccountId
) => {
    try {
        const profile = await getInstagramProfile();

        if (
            String(profile?.id) !== instagramAccountId ||
            typeof profile?.username !== "string" ||
            !/^[a-zA-Z0-9._]{1,30}$/.test(
                profile.username
            )
        ) {
            return null;
        }

        return `https://www.instagram.com/${profile.username}/`;

    } catch (error) {
        console.warn("Creator profile lookup failed", {
            error: getSafeMetaError(error),
        });

        return null;
    }
};

// Mark a claimed conversation as failed
const markConversationFailed = async (
    claimFilter,
    error
) => {
    const safeError = getSafeMetaError(error);

    await Conversation.updateOne(
        claimFilter,
        {
            $set: {
                status: "failed",

                error: safeError,

                processingStartedAt: null,
            },
        }
    );

    return safeError;
};

// Send the final product link
const sendProductLink = async ({
    conversation,
    senderId,
    claimFilter,
    interactionTimestamp,
    isFollowing,
}) => {
    if (
        !isMessagingWindowValid(
            interactionTimestamp
        )
    ) {
        await updateClaimedConversation(
            claimFilter,
            {
                status: "expired",

                error: "Messaging window expired",

                processingStartedAt: null,
            }
        );

        return false;
    }

    // Verify that this operation still owns the claim
    const stillClaimed = await Conversation.exists({
        ...claimFilter,

        expiresAt: {
            $gt: new Date(),
        },
    });

    if (!stillClaimed) {
        console.warn(
            "Product link delivery claim unavailable",
            {
                conversationId:
                    String(conversation._id),
            }
        );

        return false;
    }

    const response = await sendDirectMessage(
        senderId,
        conversation.linkMessage
    );

    validateMessageResponse(response);

    await updateClaimedConversation(
        claimFilter,
        {
            status: "completed",

            linkMessageId: response.message_id,

            linkSentAt: new Date(),

            processingStartedAt: null,

            error: null,
        }
    );

    console.log("Conversation completed", {
        conversationId: String(conversation._id),

        initialFollowerStatus:
            conversation.initialFollowerStatus,

        isFollowing,
    });

    return true;
};

// Fall back to the original product link if
// the follow invitation could not be confirmed
const fallbackToProductLink = async ({
    conversation,
    senderId,
    interactionTimestamp,
    invitationError,
}) => {
    const now = new Date();

    const identityFilter =
        getConversationFilter(conversation);

    // Atomically reclaim the conversation.
    // If the user already clicked Continue to link,
    // this claim will fail and prevent duplicate DMs.
    const fallbackConversation =
        await Conversation.findOneAndUpdate(
            {
                ...identityFilter,

                status: "awaiting_link_confirmation",

                followInvitationMessageId: null,

                expiresAt: {
                    $gt: now,
                },
            },
            {
                $set: {
                    status: "processing",

                    processingStartedAt: now,

                    error: null,
                },
            },
            {
                new: true,
            }
        ).lean();

    if (!fallbackConversation) {
        console.log(
            "Invitation fallback skipped. Conversation no longer available.",
            {
                conversationId:
                    String(conversation._id),
            }
        );

        return false;
    }

    const fallbackClaimFilter =
        getClaimFilter(fallbackConversation);

    console.warn(
        "Follow invitation unsuccessful. Falling back to product link.",
        {
            conversationId:
                String(conversation._id),

            error: getSafeMetaError(invitationError),
        }
    );

    try {
        return await sendProductLink({
            conversation: fallbackConversation,

            senderId,

            claimFilter: fallbackClaimFilter,

            interactionTimestamp,

            isFollowing:
                fallbackConversation.isFollowing,
        });

    } catch (error) {
        const safeError =
            await markConversationFailed(
                fallbackClaimFilter,
                error
            );

        console.error(
            "Fallback product link delivery failed",
            {
                conversationId:
                    String(conversation._id),

                error: safeError,
            }
        );

        return false;
    }
};

// Send the separate follow invitation
const sendFollowInvitation = async ({
    conversation,
    automation,
    senderId,
    claimFilter,
    interactionTimestamp,
}) => {
    const configuredMessage =
        automation.followerVerification
            ?.followInvitationMessage;

    const invitationMessage =
        typeof configuredMessage === "string" &&
        configuredMessage.trim() &&
        configuredMessage.length <= 640
            ? configuredMessage.trim()
            : DEFAULT_FOLLOW_INVITATION;

    const profileUrl = await getCreatorProfileUrl(
        conversation.instagramAccountId
    );

    const buttons = [];

    // Add the profile button if profile lookup succeeded
    if (profileUrl) {
        buttons.push({
            type: "web_url",

            title: "Visit my profile",

            url: profileUrl,
        });
    }

    // Following is optional
    buttons.push({
        type: "postback",

        title: "Continue to link",

        payload: getContinuePayload(
            conversation._id
        ),
    });

    // Recheck the messaging window before sending
    if (
        !isMessagingWindowValid(
            interactionTimestamp
        )
    ) {
        await updateClaimedConversation(
            claimFilter,
            {
                status: "expired",

                error: "Messaging window expired",

                processingStartedAt: null,
            }
        );

        return false;
    }

    // IMPORTANT:
    // Transition the conversation BEFORE sending
    // the invitation to prevent early-click races.
    await updateClaimedConversation(
        {
            ...claimFilter,

            expiresAt: {
                $gt: new Date(),
            },
        },
        {
            status: "awaiting_link_confirmation",

            followInvitationMessage:
                invitationMessage,

            followInvitationMessageId: null,

            followInvitationSentAt: null,

            processingStartedAt: null,

            error: null,
        }
    );

    let response;

    try {
        response =
            await sendDirectMessageWithButton(
                senderId,

                invitationMessage,

                buttons
            );

        validateMessageResponse(response);

    } catch (error) {
        // The invitation may have failed or its
        // delivery outcome may be unconfirmed.
        //
        // The atomic fallback claim prevents the
        // fallback and Continue button from both
        // sending the final product link.
        return await fallbackToProductLink({
            conversation,

            senderId,

            interactionTimestamp,

            invitationError: error,
        });
    }

    // Save only invitation metadata.
    // Never overwrite the conversation status here.
    //
    // The user may already have clicked Continue
    // and the conversation may even be completed.
    try {
        const metadataResult =
            await Conversation.updateOne(
                {
                    ...getConversationFilter(
                        conversation
                    ),

                    followInvitationMessageId: null,
                },
                {
                    $set: {
                        followInvitationMessageId:
                            response.message_id,

                        followInvitationSentAt:
                            new Date(),
                    },
                }
            );

        if (metadataResult.matchedCount !== 1) {
            console.warn(
                "Follow invitation metadata was not saved",
                {
                    conversationId:
                        String(conversation._id),
                }
            );
        }

    } catch (error) {
        // Meta accepted the invitation.
        // Do not resend it because metadata saving failed.
        console.error(
            "Follow invitation metadata update failed",
            {
                conversationId:
                    String(conversation._id),

                name: error.name,
            }
        );
    }

    console.log("Follow invitation accepted", {
        conversationId: String(conversation._id),

        hasProfileButton: Boolean(profileUrl),
    });

    return true;
};

// Process opening and continue button interactions
const processConversationPostback = async (
    instagramAccountId,
    event
) => {
    const parsedPayload = parseConversationPayload(
        event?.postback?.payload
    );

    if (!parsedPayload) {
        return false;
    }

    const {
        conversationId,
        action,
    } = parsedPayload;

    const senderId = event.sender?.id;

    if (
        typeof senderId !== "string" ||
        !/^\d{1,50}$/.test(senderId) ||
        event.recipient?.id !== instagramAccountId ||
        instagramAccountId !==
            process.env.INSTAGRAM_ACCOUNT_ID
    ) {
        return false;
    }

    const now = new Date();

    const interactionTimestamp = Number(
        event.timestamp
    );

    if (
        !isMessagingWindowValid(
            interactionTimestamp
        )
    ) {
        console.warn(
            "Invalid or expired interaction"
        );

        return false;
    }

    // Each button is allowed in a specific state
    const expectedStatus =
        action === "continue_link"
            ? "awaiting_link_confirmation"
            : "awaiting_interaction";

    // Atomically claim the conversation
    const conversation =
        await Conversation.findOneAndUpdate(
            {
                _id: conversationId,

                instagramAccountId,

                recipientId: senderId,

                status: expectedStatus,

                expiresAt: {
                    $gt: now,
                },
            },
            {
                $set: {
                    status: "processing",

                    processingStartedAt: now,

                    lastInteractionAt: new Date(
                        interactionTimestamp
                    ),

                    error: null,
                },
            },
            {
                new: true,
            }
        ).lean();

    if (!conversation) {
        console.log(
            "Conversation unavailable or already processed",
            {
                conversationId,

                action,
            }
        );

        return false;
    }

    const claimFilter =
        getClaimFilter(conversation);

    try {
        // Ensure the automation is still active
        const automation = await Automation.findOne({
            _id: conversation.automationId,

            instagramAccountId,

            isActive: true,
        }).lean();

        if (!automation) {
            await updateClaimedConversation(
                claimFilter,
                {
                    status: "failed",

                    error:
                        "Automation is no longer active",

                    processingStartedAt: null,
                }
            );

            return false;
        }

        // Retrieve the current follower status
        const {
            isFollowing,
            followerCheckedAt,
        } = await checkFollowerStatus(senderId);

        const followerFields = {
            isFollowing,

            followerCheckedAt,
        };

        // Preserve the initial follower status
        if (action === "get_link") {
            followerFields.initialFollowerStatus =
                isFollowing;
        }

        await updateClaimedConversation(
            claimFilter,

            followerFields
        );

        if (action === "get_link") {
            conversation.initialFollowerStatus =
                isFollowing;
        }

        // First interaction from a non-follower
        if (
            action === "get_link" &&
            isFollowing === false &&
            automation.followerVerification?.enabled
        ) {
            return await sendFollowInvitation({
                conversation,

                automation,

                senderId,

                claimFilter,

                interactionTimestamp,
            });
        }

        // Existing followers, unknown follower status,
        // or users clicking Continue to link
        return await sendProductLink({
            conversation,

            senderId,

            claimFilter,

            interactionTimestamp,

            isFollowing,
        });

    } catch (error) {
        const safeError =
            await markConversationFailed(
                claimFilter,
                error
            );

        console.error(
            "Conversation processing failed",
            {
                conversationId:
                    String(conversation._id),

                action,

                error: safeError,
            }
        );

        return false;
    }
};

module.exports = {
    createConversation,
    getConversationPayload,
    getContinuePayload,
    isConversationPayload,
    processConversationPostback,
};
