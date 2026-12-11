const mongoose = require("mongoose");

const {
    getInstagramProfile,
    getWebhookSubscriptions,
} = require("../services/instagram.service");

const getSettings = async (req, res, next) => {
    try {
        const instagramAccountId =
            process.env.INSTAGRAM_ACCOUNT_ID;

        const appId = process.env.INSTAGRAM_APP_ID;

        const [
            profileResult,
            subscriptionResult,
        ] = await Promise.allSettled([
            getInstagramProfile(),
            getWebhookSubscriptions(),
        ]);

        const profile =
            profileResult.status === "fulfilled"
                ? profileResult.value
                : null;

        let commentsSubscribed = null;

        if (
            subscriptionResult.status === "fulfilled" &&
            appId
        ) {
            const subscriptions =
                subscriptionResult.value?.data;

            if (Array.isArray(subscriptions)) {
                const app = subscriptions.find(
                    (item) =>
                        String(item.app_id ?? item.id) === String(appId)
                );

                if (!app) {
                    commentsSubscribed = false;
                } else if (
                    Array.isArray(app.subscribed_fields)
                ) {
                    commentsSubscribed =
                        app.subscribed_fields.includes(
                            "comments"
                        );
                }
            }
        }

        return res.status(200).json({
            success: true,

            data: {
                instagram: {
                    accountId: instagramAccountId,
                    connected: Boolean(profile),
                    profile,
                },

                integration: {
                    graphApiVersion:
                        process.env.GRAPH_API_VERSION,

                    graphApiReachable:
                        profileResult.status === "fulfilled",

                    databaseConnected:
                        mongoose.connection.readyState === 1,

                    subscriptionCheckSuccessful:
                        subscriptionResult.status === "fulfilled",

                    commentsSubscribed,

                    checkedAt: new Date().toISOString(),
                },
            },
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getSettings,
};