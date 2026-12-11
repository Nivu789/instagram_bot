require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/database");
const Automation = require("../models/automation.model");

const seedAutomation = async () => {
  try {
    await connectDB();

    await Automation.init();

    const automation = await Automation.findOneAndUpdate(
      {
        instagramAccountId: process.env.INSTAGRAM_ACCOUNT_ID,
        mediaId: process.env.TARGET_MEDIA_ID,
      },
      {
        $setOnInsert: {
          name: "My First Instagram Automation",

          instagramAccountId:
            process.env.INSTAGRAM_ACCOUNT_ID,

          mediaId: process.env.TARGET_MEDIA_ID,

          keywords: ["link", "buy", "price"],

          message: `Hey! Thanks for commenting ❤️

Here's the product link you requested:

{{productLink}}

Happy shopping!`,

          productLink: process.env.PRODUCT_LINK,

          publicReply: {
            enabled: false,
            message: "Sent you a DM! ❤️",
          },

          isActive: true,
        },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      }
    );

    console.log("Automation:", automation);
  } catch (error) {
    console.error(error.message);
  } finally {
    await mongoose.disconnect();
  }
};

seedAutomation();