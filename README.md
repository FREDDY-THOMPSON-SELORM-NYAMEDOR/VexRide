# VEX Ride Sharing App

A fullstack ride-sharing MVP with real-time matching, Paystack payment flow, mocked ride booking, and live groups.

## Features

- Real-time ride matching using Socket.io
- Paystack transaction initialization and verification
- Mocked Uber/Bolt ride booking with driver/car/ETA details
- Live group creation, join, and booking notifications
- Fullstack app with separate backend and Expo frontend
- Seeded data for quick local testing
- Firebase Cloud Messaging pushes for ride, group, chat, and system activity

## Backend

### Setup

1. Open a terminal and navigate to `backend`
2. Install dependencies:

```bash
cd backend
npm install
```

3. Create a `.env` file in `backend` with:

```env
PAYSTACK_SECRET_KEY=sk_test_xxxxxxxx
PAYSTACK_CALLBACK_URL=http://localhost:4000/paystack/callback
DB_NAME=vex
DB_USER=postgres
DB_PASSWORD=postgres
DB_HOST=localhost
DB_PORT=5432
PORT=4000
FIREBASE_PROJECT_ID=your-firebase-project-id
AUTH_TOKEN_SECRET=use-a-long-random-secret-at-least-32-characters
SYSTEM_NOTIFICATION_SECRET=use-a-separate-long-random-secret
```

The backend requires Node.js 22 or newer. For Firebase Admin, use either `FIREBASE_SERVICE_ACCOUNT_JSON` (the complete service-account JSON encoded as one environment-variable value) or set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account JSON file path. Do not commit credentials. Keep `AUTH_TOKEN_SECRET` stable across backend restarts; it signs expiring registration credentials used by push-token endpoints.

4. Start the backend:

```bash
npm run dev
```

### API Endpoints

- `POST /findRide` — publish a ride request for manual rider discovery and invitations
- `GET /api/marketplace?userId=...&requestId=...` — find riders on similar routes
- `POST /api/connections` and `PATCH /api/connections/:id` — request and accept a shared ride
- `GET /api/requests` and `PATCH /api/requests/:id` — manage and finalize ride groups
- `POST /confirmMatch` and `GET /activeRides/:userId` — confirm and view matched rides
- `POST /processPayment` — initialize Paystack payment for a match
- `GET /verifyPayment/:reference` — verify Paystack transaction status
- `POST /createGroup` — create a live group
- `GET /browseGroups` — list groups
- `POST /joinGroup` — join a group
- `POST /bookGroupRide` — book a group ride mock

### Known limitation: concurrent ride-connection updates

Ride-connection availability and acceptance checks currently run in application code without a database transaction or row-level locks. Sequential checks prevent many stale invitations, but simultaneous send/accept actions can still race and create conflicting ride intents.

Future hardening should perform the checks and related connection/ride-request status updates in short Sequelize transactions, locking the involved user rows in a consistent order and rechecking state before writing. Emit Socket.IO events only after the transaction commits. Consider a partial unique database index for pending outgoing requests only if the product rule is to allow at most one such request per user.

## Frontend

### Setup

1. Open a terminal and navigate to `frontend`
2. Install dependencies:

```bash
cd frontend
npm install
```

3. Launch the Expo app:

```bash
npm start
```

4. Open the app in Expo Go, Android emulator, or web.

### Notes

- The frontend uses the deployed backend by default at `https://vexride.onrender.com`
- To point a build at a different backend, set `EXPO_PUBLIC_API_BASE_URL`
- Socket.io is used for live ride/group notifications
- Use Paystack test card `4084 4084 0840 8408` with any future expiry and CVV
- Ride discovery and live ride views use Mapbox. Set `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` in the frontend build environment for map tiles and road routes.
- Native Android/iOS builds require an `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` secret with Mapbox `DOWNLOADS:READ` scope. Expo Go does not include the native Mapbox SDK; create a development or production build after setting the secret.
- Existing ride/group coordinates are used for map markers. Newly created community groups store selected pickup and destination coordinates when the locations are selected from search or pinned on the map.

### Progressive web app

Build the installable web export from `frontend` with `npm run export:web`; deploy the generated `dist` directory over HTTPS. The export includes the web manifest, install icons, offline page, and service worker. Vercel serves the SPA fallback for deep links and applies revalidation headers to the worker and manifest. Supported Chromium browsers can expose Create Request, Discover Riders, Community (the existing group-ride browser), and Messages (ride conversations) app shortcuts. The community shortcut opens group rides; VexRide does not currently have a social feed.

The worker caches the app shell, static assets, fonts, and icons, and uses network-first caching for selected read-only ride, group, request, and chat endpoints. Private API caches are cleared when a user logs out or switches accounts. Deep links include `/request/:id`, `/group/:id`, and `/chat/:id` (add `?type=group` for a group chat).

### Push notifications

VexRide uses Firebase Cloud Messaging for native Android and web/PWA push. Push permission is requested after login; device tokens are registered to the signed-in user and removed on logout. Socket.IO remains responsible for live in-app updates while the app is open.

- Create Android and Web apps in the Firebase project identified by `FIREBASE_PROJECT_ID`.
- For Android, download `google-services.json` into `frontend` (it is git-ignored), then set `GOOGLE_SERVICES_JSON_PATH=./google-services.json` when running a local Expo build. For remote EAS builds, store the file as an EAS file-type environment variable and set `GOOGLE_SERVICES_JSON_PATH` to its provided path. Expo Go does not include React Native Firebase; use a development or production native build.
- For Web/PWA, configure these frontend build-time variables with the matching Firebase Web app values: `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID`, and `EXPO_PUBLIC_FIREBASE_VAPID_KEY`. Enable Firebase Cloud Messaging in the Web app, create a Web Push certificate key pair, and serve the app over HTTPS.
- To enable iOS later, add the Firebase iOS app, configure APNs credentials in Firebase, and set `IOS_GOOGLE_SERVICES_FILE_PATH` to the uncommitted `GoogleService-Info.plist` during the iOS build (use an EAS file-type environment variable for remote builds). iOS delivery has not been validated in this implementation.
- Backend push delivery is disabled until Firebase Admin credentials are configured. System updates can be sent with `POST /api/system-notifications`, the `x-system-notification-key: $SYSTEM_NOTIFICATION_SECRET` header, and JSON `{ "title": "...", "body": "...", "url": "/", "userIds": [123] }`; omit `userIds` to send to all registered devices.
- Existing signed-in users should log out and back in once after deploying this change so their app obtains the new device-registration credential.

The backend sends connection, matching, group, ride, chat, and system notifications only to the intended user/device tokens. Push delivery requires valid Firebase project and platform credentials; without them, real-time Socket.IO behavior remains available.

Background write queuing and periodic background refresh are not enabled: browser support is inconsistent, and chat messages currently use Socket.IO rather than an idempotent HTTP outbox.

### Search engine sitemap

The static sitemap is published at `/sitemap.xml` and referenced by `/robots.txt`. It currently lists the canonical public entry page only. Ride requests, groups, chats, payments, and tracking routes are omitted because they are user-specific application flows rather than public search landing pages.

### Rider profiles

Rider markers currently use initials-only avatars; profile images are not required or displayed. The backend reserves a nullable `profile_image` field for future enrichment. A future profile editor can let riders update their display name and add an image through an upload/storage flow; keep these details optional and retain the initials avatar as a fallback when no image is available.

## Running Locally

Start backend and frontend in separate terminals:

```bash
cd backend
npm run dev
```

```bash
cd frontend
npm start
```

## Quick Test Flow

1. Open the frontend app
2. Tap `Find Ride`
3. Continue to payment
4. Complete payment through Paystack test checkout
5. Verify payment and book ride
6. Explore groups and watch live updates

## Styling

- Bold teal + orange color theme
- Modern mobile-ready UI
- Placeholders for logo and ride details

## Important

- Use a Paystack test secret key for payments
- If PostgreSQL is unavailable, the backend will use in-memory fallback data

Enjoy building and testing the VEX app!
