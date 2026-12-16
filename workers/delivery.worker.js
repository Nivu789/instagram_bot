
const Delivery = require("../models/delivery.model");
const Conversation = require("../models/conversation.model");

const {
    processNextScheduledDM,
    processNextScheduledPublicReply,
} = require("../services/automation.service");

const POLL_INTERVAL_MS = 2000;
const MAX_JOBS_PER_CYCLE = 10;

const STALE_JOB_TIMEOUT_MS = 5 * 60 * 1000;
const RECOVERY_INTERVAL_MS = 60 * 1000;

let isRunning = false;
let timer = null;
let activeCycle = null;
let lastRecoveryAt = 0;

// Handle interrupted deliveries and conversations
const recoverInterruptedJobs = async () => {
    const instagramAccountId =
        process.env.INSTAGRAM_ACCOUNT_ID;

    if (!instagramAccountId) {
        return;
    }

    const now = new Date();

    const cutoff = new Date(
        now.getTime() - STALE_JOB_TIMEOUT_MS
    );

    // 1. Mark interrupted private DMs as unconfirmed
    const dmResult = await Delivery.updateMany(
        {
            instagramAccountId,
            status: "pending",
            scheduledAt: {
                $type: "date",
            },
            processingStartedAt: {
                $type: "date",
                $lte: cutoff,
            },
        },
        {
            $set: {
                status: "failed",
                error:
                    "Delivery interrupted. DM outcome is unconfirmed.",
            },
        }
    );

    // 2. Mark interrupted public replies as unconfirmed
    const replyResult = await Delivery.updateMany(
        {
            instagramAccountId,
            status: "sent",
            "publicReply.status": "pending",
            "publicReply.scheduledAt": {
                $type: "date",
            },
            "publicReply.processingStartedAt": {
                $type: "date",
                $lte: cutoff,
            },
        },
        {
            $set: {
                "publicReply.status": "failed",
                "publicReply.error":
                    "Delivery interrupted. Public reply outcome is unconfirmed.",
            },
        }
    );

    // 3. Recover interrupted conversations
    const conversationResult =
        await Conversation.updateMany(
            {
                instagramAccountId,

                status: "processing",

                processingStartedAt: {
                    $type: "date",
                    $lte: cutoff,
                },
            },
            {
                $set: {
                    status: "failed",

                    // UPDATED: Covers both invitation
                    // and final product link delivery
                    error:
                        "Conversation interrupted. Message delivery outcome is unconfirmed.",

                    processingStartedAt: null,
                },
            }
        );

    // 4. Mark expired conversations waiting for
    // the initial product link button interaction
    const expiredInteractionResult =
        await Conversation.updateMany(
            {
                instagramAccountId,

                status: "awaiting_interaction",

                expiresAt: {
                    $lte: now,
                },
            },
            {
                $set: {
                    status: "expired",

                    error:
                        "Conversation expired before user interaction.",

                    processingStartedAt: null,
                },
            }
        );

    // 5. NEW: Mark expired conversations waiting
    // for the Continue to link button interaction
    const expiredConfirmationResult =
        await Conversation.updateMany(
            {
                instagramAccountId,

                status: "awaiting_link_confirmation",

                expiresAt: {
                    $lte: now,
                },
            },
            {
                $set: {
                    status: "expired",

                    error:
                        "Conversation expired before product link confirmation.",

                    processingStartedAt: null,
                },
            }
        );

    // Log interrupted deliveries
    if (
        dmResult.modifiedCount > 0 ||
        replyResult.modifiedCount > 0
    ) {
        console.warn("Interrupted deliveries detected", {
            privateDMs: dmResult.modifiedCount,
            publicReplies: replyResult.modifiedCount,
        });
    }

    // Log interrupted conversations
    if (conversationResult.modifiedCount > 0) {
        console.warn(
            "Interrupted conversations detected",
            {
                conversations:
                    conversationResult.modifiedCount,
            }
        );
    }

    // Log expired conversations
    const totalExpiredConversations =
        expiredInteractionResult.modifiedCount +
        expiredConfirmationResult.modifiedCount;

    if (totalExpiredConversations > 0) {
        console.log("Expired conversations detected", {
            conversations: totalExpiredConversations,

            awaitingInteraction:
                expiredInteractionResult.modifiedCount,

            awaitingLinkConfirmation:
                expiredConfirmationResult.modifiedCount,
        });
    }
};

// Process due jobs
const processDeliveryCycle = async () => {
    try {
        // Periodically check interrupted jobs
        if (
            Date.now() - lastRecoveryAt >=
            RECOVERY_INTERVAL_MS
        ) {
            await recoverInterruptedJobs();

            lastRecoveryAt = Date.now();
        }

        // Process a bounded batch of jobs
        for (
            let index = 0;
            index < MAX_JOBS_PER_CYCLE && isRunning;
            index++
        ) {
            const dmProcessed =
                await processNextScheduledDM();

            if (!isRunning) {
                break;
            }

            const replyProcessed =
                await processNextScheduledPublicReply();

            // No more due jobs
            if (!dmProcessed && !replyProcessed) {
                break;
            }
        }
    } catch (error) {
        console.error("Delivery worker cycle failed", {
            name: error.name,
            code:
                typeof error.code === "number"
                    ? error.code
                    : undefined,
        });
    }
};

// Schedule the next polling cycle
const scheduleNextCycle = () => {
    if (!isRunning) {
        return;
    }

    timer = setTimeout(() => {
        timer = null;

        if (!isRunning) {
            return;
        }

        activeCycle = processDeliveryCycle()
            .finally(() => {
                activeCycle = null;

                if (isRunning) {
                    scheduleNextCycle();
                }
            });
    }, POLL_INTERVAL_MS);
};

// Start the background worker
const startDeliveryWorker = () => {
    if (isRunning || activeCycle) {
        return;
    }

    if (!process.env.INSTAGRAM_ACCOUNT_ID) {
        throw new Error(
            "INSTAGRAM_ACCOUNT_ID is required"
        );
    }

    isRunning = true;
    lastRecoveryAt = 0;

    console.log("Delivery worker started", {
        pollIntervalMs: POLL_INTERVAL_MS,
        maxJobsPerCycle: MAX_JOBS_PER_CYCLE,
        recoveryIntervalMs: RECOVERY_INTERVAL_MS,
        staleJobTimeoutMs: STALE_JOB_TIMEOUT_MS,
    });

    scheduleNextCycle();
};

// Gracefully stop the background worker
const stopDeliveryWorker = async () => {
    isRunning = false;

    if (timer) {
        clearTimeout(timer);
        timer = null;
    }

    // Wait for the current operation to finish
    if (activeCycle) {
        await activeCycle;
    }

    console.log("Delivery worker stopped");
};

module.exports = {
    startDeliveryWorker,
    stopDeliveryWorker,
};
