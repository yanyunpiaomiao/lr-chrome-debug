# lr-chrome-debug

[简体中文](README.md) · English · [Download v0.1.1 ZIP](https://github.com/yanyunpiaomiao/lr-chrome-debug/releases/download/v0.1.1/lr-chrome-debug-0.1.1.zip) · [MIT](LICENSE)

Redirect selected gateway requests from one Chrome tab to services on your laptop or LAN. Other tabs and unselected services keep using the gateway. This Manifest V3 extension runs without a separate proxy process.

For example, enabling `lr-purchase` removes the service prefix while preserving the path and query string.

```text
http://192.168.1.20:9999/lr-purchase/orders?page=1
                         ↓
http://127.0.0.1:9095/orders?page=1
```

![LR Local Debug popup](preview.png)

## Configure the extension

Use Chrome 120 or later. Replace the sample addresses before installing. Keep an unchanged copy for the verification scripts.

| Setting | Where to change it |
| --- | --- |
| Development site `dev.example.test` | Replace the hostname in `extension/manifest.json`, `extension/routes.js` and `extension/popup.js` with your trusted development host. |
| Gateway `192.168.1.20:9999` | Update the host IP in `manifest.json` and the gateway URL and default targets in `routes.js`. |
| Service prefix `lr-` | If you use a different prefix, update the defaults and validation in `routes.js`, the new row default in `popup.js` and the placeholder in `popup.html`. |

Keep the hostname and service name checks in place. Supported pages use HTTP on the configured development host, localhost, a loopback address or a private IPv4 address. Use a trusted local or private address and port for each target, such as `127.0.0.1:9095`.

## Start a session

1. Extract the ZIP or clone the repository. Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked** and select the **extension** directory containing `manifest.json`. Reload the extension after editing its files.
2. Start your target service and sign in to the development site. Open the extension on the tab you want to debug. Check the page origin and gateway.
3. Routing starts off. Select your services, check their addresses and click **在当前页启用** (Enable on this tab). Review any host permission requests before granting access.
4. Once you see the **ON** badge, send a read-only request. Check the final URL in the DevTools Network panel or check logs and breakpoints on the target.
5. Click **应用修改** (Apply changes) after editing services. Click **停止联调** (Stop) to remove the rules. Closing the tab, navigating to another origin or restarting the browser also stops the session. Service settings stay on your machine.

Only one tab can be active at a time. Stop the current session before switching tabs. Disable any previous copy of the extension to prevent conflicting rules.

## Scope and permissions

- The extension matches the complete first path segment after the gateway URL. It handles Fetch and XMLHttpRequest. Address bar navigation, WebSockets, standalone downloads and server-to-server Feign calls are unaffected.
- Chrome’s `declarativeNetRequest` rules redirect requests and set CORS response headers for the selected tab and target ports, including OPTIONS preflight responses. The server can still reject a preflight, and the browser can block local network access.
- The extension requests HTTP host permissions as needed. It does not read or store tokens, request bodies or response data. HTTP is unencrypted and forwarded requests can carry credentials and business data. Use trusted development sites and targets only.
- Routing bypasses the gateway and includes writes. The extension does not retry or fall back to the gateway if a target is unreachable. The web app may retry. Databases, caches and message queues may still be shared. Use isolated test data.
- For 401, 403 or CORS errors, stop the session and check authentication, target addresses, request headers and the browser console. Keep browser security protections enabled.

## Verification

Use the unchanged sample configuration, Node.js 20+ and a Chromium browser that supports loading unpacked extensions. Set the `PROBE_BROWSER` environment variable to the full path of the browser executable, then run the following commands.

```sh
cd verify
npm ci
node check.cjs
```

Tests use a temporary browser profile and loopback HTTP servers. Edge 159 checks covered query parameters, mock authentication and tenant headers, a single POST, tab isolation, start and stop controls, and unavailable targets. The last case intentionally produces a connection error. Run `node preview.cjs` to regenerate the screenshot.
