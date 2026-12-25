import { testSettings } from "../integration/url";
import { browserDatabaseUrl } from "./url";

// Set before the app's modules load, so they can never reach another database.
Object.assign(process.env, testSettings(browserDatabaseUrl()));
