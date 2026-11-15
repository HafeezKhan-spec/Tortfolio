// Single switch between mock and real services. Set VITE_USE_MOCKS=false and VITE_API_BASE_URL to use the backend.
import type { Services } from "./contracts";
import { realServices } from "./real";
import { mockServices } from "./mock";

export const USE_MOCKS = (import.meta.env.VITE_USE_MOCKS as string | undefined) !== "false";
export const api: Services = USE_MOCKS ? mockServices : realServices;
export { ApiError } from "./client";
export type { Services } from "./contracts";
