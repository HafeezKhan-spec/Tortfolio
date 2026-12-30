import { appBaseUrl } from "../env";
import { publicOrigin } from "../api";

export function requestOrigin(request: Request) {
  return appBaseUrl(publicOrigin(request, new URL(request.url)));
}

export function mcpResourceUrl(request: Request) {
  return `${requestOrigin(request)}/mcp`;
}

export function issuerUrl(request: Request) {
  return requestOrigin(request);
}
