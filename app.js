require("dotenv").config();

const express = require("express");
const webhookRoutes = require("./routes/webhook.routes");

const app = express();

const PORT = process.env.PORT || 5000;

app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get("/", (req, res) => {
  res.send("Instagram Automation Server is running");
});

app.use("/webhook", webhookRoutes);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});