require("dotenv").config();

const {
  getInstagramAccounts,
} = require("./services/instagram.service");

const test = async () => {
  try {
    const data = await getInstagramAccounts();

    console.log(JSON.stringify(data, null, 2));
  } catch (error) {
    console.error(
      error.response?.data || error.message
    );
  }
};

test();