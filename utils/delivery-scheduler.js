
const { randomInt } = require("node:crypto");

const DELAY_CONFIG = Object.freeze({
    privateDM: Object.freeze({
        min: 5,
        max: 15,
    }),

    publicReply: Object.freeze({
        min: 15,
        max: 30,
    }),
});

// Generate a random delay in milliseconds
const getRandomDelay = (min, max) => {
    if (
        !Number.isSafeInteger(min) ||
        !Number.isSafeInteger(max) ||
        min < 0 ||
        max < min ||
        max > 3600
    ) {
        throw new Error("Invalid delay configuration");
    }

    return randomInt(min, max + 1) * 1000;
};

// Calculate a future delivery time
const getScheduledTime = (config) => {
    const delay = getRandomDelay(
        config.min,
        config.max
    );

    return new Date(Date.now() + delay);
};

// Schedule private DM
const getDMScheduledAt = () => {
    return getScheduledTime(
        DELAY_CONFIG.privateDM
    );
};

// Schedule public reply
const getPublicReplyScheduledAt = () => {
    return getScheduledTime(
        DELAY_CONFIG.publicReply
    );
};

module.exports = {
    DELAY_CONFIG,
    getRandomDelay,
    getDMScheduledAt,
    getPublicReplyScheduledAt,
};
