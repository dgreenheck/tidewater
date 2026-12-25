# Phone controls

Tidewater still runs on the computer and saves there. A phone can drive the single player
(P1). Keyboard and mouse remain available. Start with **Play with phone** or find it in
**Controls** (F1). If the mouse is captured, press Esc first.

**Connect** creates a private room on Controller+. Keep its QR and short code private.
Anyone with the invitation can take the open seat. Scan with the phone camera, choose
**Join in your browser** and follow the prompts. You can also use **Enter Code** in
Controller+ when a code is shown. No account or installation is needed. Turn the phone
sideways and tap **Explore**. Starting from the phone leaves the mouse free. Click the game
to capture it and enable audio if the browser requires a local gesture.

| Where | Phone controls |
| --- | --- |
| On foot or on deck | Left stick moves, right stick looks. Hold Sprint while moving. Jump, Interact or take out the Rod. |
| In the water | Up, Dive, Sprint, Interact to board |
| At the boat | Interact near the boat to board, again by the wheel to steer. Leave stands up. Interact at the rail to disembark. |
| At the wheel | Left stick steers and controls throttle. Hold Boost while moving forward. Right stick looks. Camera switches view. Light toggles the flashlight. |
| Fishing | Hold Cast for distance and release. Strike when the bobber goes under. Hold Reel and let go in the red. Retrieve brings in an empty line. Put away the rod before interacting. |
| Menus | Select opens the cooler. Previous and Next focus an action, Choose activates it. Start opens Controls, including the time toggle. Use Next or Skip in the guide and Continue on a catch. |

Leave the original phone tab open if the link drops. Controller+ reserves the seat for
up to five minutes. The phone can resume the same P1. **Controls → P1 → Disconnect · Use
local controls** ends the room, including while reconnecting. Pair again there to use a
different phone. The world keeps running, including boat drift and fish fights. A reconnect
doesn't reset the camera, boat or save. The computer still handles settings and photo mode.

## Deployment and trust

Use Node 22.12+ and the lockfile. Run `npm ci` and `npm run dev`, then open
`http://127.0.0.1:5189` in a WebGPU browser. The phone connects through the service and
needs no access to this loopback address. Both devices need Internet access for pairing
and play over the relay.

- Default `npm run build` exposes the option. Only Connect or Retry loads the local Vite
  chunk built from `@controller-plus/sdk/relay-host`. The lockfile pins the GitHub archive
  for controller-plus/sdk v0.40.0, commit `e0f534255a4457a3ae4babc0a3939e61003eb775`.
  The SDK is source-available under All Blue LLC's Controller+ SDK Integration License
  v0.1. Retain [the notices](../public/controller-plus-LICENSE.txt) with distributions.
- `VITE_PHONE=off npm run build` omits the phone UI and SDK chunk. The same flag works
  with `npm run dev`. The pinned dependency remains available to tests. For isolated tests
  only, `VITE_PHONE=local` requires a same-origin room API and WebSocket relay supplied by
  a test fixture. Vite alone does not provide them. There is no production fallback.
- Room creation POSTs Tidewater's ID and title and a one-player limit to
  `https://controller.plus/relay/api/rooms`, without fetch credentials or a referrer.
  The game trusts that service for the invitation, the browser client on the phone,
  the socket endpoint, the roster and input. The host uses the returned WebSocket.
  Relay discovery, peer connections and SDK local gamepad monitoring are disabled.
- The service sees ordinary network metadata, room and device identifiers, the phone's
  chosen name, input and the active control layout (including its context). The game sends
  no save, score, position, inventory, chat or account data. No analytics call is added.
  Host credentials stay in memory. Closing the page requests room shutdown.
- The host accepts sequenced relay input for its assigned player. SDK 0.40 emits both
  raw relay frames and accepted snapshots, with the same button array. The adapter uses
  this detail to distinguish real releases from stale or synthetic neutral input.
  Keep the relay regression in `node test/phone.mjs` when upgrading. A neutral sent by
  the phone itself (for example on blur) is indistinguishable from a physical release.
  A disconnect before the bobber launches cancels the phone cast. A line already in
  flight stays in play.
