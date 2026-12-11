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

module.exports = {
  getInstagramAccounts,
};