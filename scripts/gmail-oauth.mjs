// One-time local helper: obtain a Gmail API refresh token with the gmail.send scope.
// Run on your machine only. Never commit the printed token or the git-ignored output file.
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { google } from "googleapis";

const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const PORT = Number(process.env.GOOGLE_OAUTH_PORT || 53682);
const REDIRECT = process.env.GOOGLE_OAUTH_REDIRECT_URI || `http://127.0.0.1:${PORT}/oauth2callback`;

try {
  process.loadEnvFile?.(".env");
} catch {
  /* no .env file */
}

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error(
    "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the environment or a git-ignored .env file.",
  );
  process.exit(1);
}

const oauth2 = new google.auth.OAuth2(clientId, clientSecret, REDIRECT);
const authUrl = oauth2.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [SCOPE],
});

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
    if (url.pathname !== "/oauth2callback") {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const error = url.searchParams.get("error");
    if (error) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("Authorization was denied. You can close this window.");
      console.error("Google returned an authorization error.");
      server.close();
      process.exitCode = 1;
      return;
    }
    const code = url.searchParams.get("code");
    if (!code) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("Missing authorization code.");
      return;
    }
    const { tokens } = await oauth2.getToken(code);
    if (!tokens.refresh_token) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(
        "No refresh token was returned. Revoke Tortfolio access in the Google account and run this script again.",
      );
      console.error(
        "Google did not return a refresh token. Revoke the app's access and retry with prompt=consent.",
      );
      server.close();
      process.exitCode = 1;
      return;
    }
    mkdirSync(".data", { recursive: true });
    const out = ".data/gmail-refresh-token.local.txt";
    writeFileSync(out, `${tokens.refresh_token}\n`, { mode: 0o600 });
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("Refresh token saved locally. You can close this window and return to the terminal.");
    console.info("Refresh token written to .data/gmail-refresh-token.local.txt (git-ignored).");
    console.info(
      "Copy it into GOOGLE_REFRESH_TOKEN on Railway. Do not commit the file or paste the token into chat logs.",
    );
    server.close();
  } catch {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end("Token exchange failed. Check the terminal.");
    console.error("Token exchange failed. Confirm the OAuth client, secret and redirect URI.");
    server.close();
    process.exitCode = 1;
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.info("Add this exact redirect URI to the Google OAuth client:");
  console.info(`  ${REDIRECT}`);
  console.info(
    "Open this URL in a browser, sign in as the Gmail account that will send mail, and approve send-only access:",
  );
  console.info(authUrl);
});
