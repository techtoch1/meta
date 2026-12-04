import { createApp } from "./app.js";
const port = Number(process.env.PORT || 3000);
const dbPath = process.env.DB_PATH || (process.env.STATE_DIRECTORY ? process.env.STATE_DIRECTORY + "/data.db" : "./data/data.db");
createApp({ dbPath }).listen(port, "127.0.0.1", () => console.log(`Portal on 127.0.0.1:${port}, database ${dbPath}`));
