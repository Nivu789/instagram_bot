const axios = require("axios");

const BASE_URL = `${process.env.GRAPH_API_URL}/${process.env.GRAPH_API_VERSION}`;

const instagramApi = axios.create({
  baseURL: BASE_URL,
  headers: {
    Authorization: `Bearer ${process.env.INSTAGRAM_ACCESS_TOKEN}`,
  },
});

const getInstagramAccounts = async () => {
  const response = await instagramApi.get(
    "/me/assigned_instagram_accounts",
    {
      params: {
        fields: "id,username",
      },
    }
  );

  return response.data;
};


const subscribeToWebhooks = async () => {
  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/subscribed_apps`,
    {
      subscribed_fields: "comments",
    }
  );

  return response.data;
};


const sendPrivateReply = async (commentId, message) => {
  const response = await instagramApi.post(
    `/${process.env.INSTAGRAM_ACCOUNT_ID}/messages`,
    {
      recipient: {
        comment_id: commentId,
      },
      message: {
        text: message,
      },
    }
  );

  return response.data;
};

module.exports = {
  getInstagramAccounts,
  subscribeToWebhooks,
  sendPrivateReply,
};