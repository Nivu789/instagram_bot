const { randomInt } = require("node:crypto");

const DELAY_CONFIG = Object.freeze({
  privateDM: Object.freeze({
    min: 0,
    max: 2,
  }),

  publicReply: Object.freeze({
    min: 2,
    max: 5,
  }),
});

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

const getScheduledTime = (config) => {
  return new Date(
    Date.now() + getRandomDelay(config.min, config.max)
  );
};

const getDMScheduledAt = () => {
  return getScheduledTime(DELAY_CONFIG.privateDM);
};

const getPublicReplyScheduledAt = () => {
  return getScheduledTime(DELAY_CONFIG.publicReply);
};

module.exports = {
  DELAY_CONFIG,
  getRandomDelay,
  getDMScheduledAt,
  getPublicReplyScheduledAt,
};
