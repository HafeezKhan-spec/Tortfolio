// The UI talks to the Tortfolio server API (/api, served by src/server). There is no browser-side mock any more.
import type { Services } from "./contracts";
import { realServices } from "./real";

export const api: Services = realServices;
export { ApiError } from "./client";
export type { Services } from "./contracts";
