require("dotenv").config();

const axios = require("axios");

const checkSubscription = async () => {
  try {
    const response = await axios.get(
      `${process.env.GRAPH_API_URL}/${process.env.GRAPH_API_VERSION}/${process.env.INSTAGRAM_ACCOUNT_ID}/subscribed_apps`,
      {
        headers: {
          Authorization: `Bearer ${process.env.INSTAGRAM_ACCESS_TOKEN}`,
        },
      }
    );

    console.log(JSON.stringify(response.data, null, 2));
  } catch (error) {
    console.error(error.response?.data || error.message);
  }
};

checkSubscription();