require("dotenv").config();

const {
  subscribeToWebhooks,
} = require("./services/instagram.service");

const subscribe = async () => {
  try {
    const data = await subscribeToWebhooks();

    console.log("Subscription response:", data);
  } catch (error) {
    console.error(
      error.response?.data || error.message
    );
  }
};

subscribe();