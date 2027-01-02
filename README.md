# SoniqStream

A music streaming web app for Afrobeats, Highlife and Amapiano. Upload tracks, build playlists, follow artists and listen from any device, with a persistent queue, lock-screen controls and per-track privacy.

**Live:** https://soniq-stream.vercel.app

![SoniqStream home screen](docs/soniq-stream.webp)

## Features

- **Streaming player**: queue, shuffle, repeat, sleep timer, next-track prefetch, lock-screen / media-key controls, volume and visualizer support
- **Persistent queue**: survives reloads; play position syncs across devices when signed in
- **Library**: uploads, liked songs, playlists, recently played
- **Upload pipeline**: audio and cover upload with metadata extraction, automatic retry when the network drops
- **Profiles and social**: follow / unfollow, followers and following lists, public profile pages
- **Privacy controls**: per-track visibility (public / unlisted / private), profile visibility, hide followers, hide profile picture
- **Search**: tracks, artists, playlists and users
- **Auth**: email + password, Google and GitHub sign-in, email verification, password reset, refresh-token sessions
- **Admin dashboard and reports**: user management and content moderation
- **Light and dark themes**, responsive desktop and mobile layouts

## Tech stack

| Layer         | Technology                                                       |
| ------------- | ---------------------------------------------------------------- |
| Client        | Vanilla JavaScript (ES modules), HTML, CSS, Vite                 |
| Server        | Node.js, Express 5, Mongoose                                     |
| Database      | MongoDB (Atlas in production)                                    |
| Audio storage | MinIO in development, Backblaze B2 (S3-compatible) in production |
| Images        | MinIO in development, Cloudinary in production                   |
| Hosting       | Vercel (client), Railway (server)                                |
| Email         | Brevo                                                            |

## How it works

- The server keeps MongoDB `_id`s internal. **Every client-facing reference uses a `uuid`.**
- Tracks are streamed with short-lived **presigned URLs** from object storage, so audio never passes through the API server. Each track payload already carries its stream URL, and the player prefetches the next one.
- Auth uses a short-lived JWT access token plus an httpOnly refresh cookie. The client reaches the API through a same-site `/api` proxy (Vercel rewrites), which keeps the cookie first-party on iOS.
- Private tracks are filtered server-side in feeds, playlists, likes, comments and streaming.

## Project structure

```
soniq-stream/
├── client/                 # Vite + vanilla JS single-page app
│   └── src/
│       ├── pages/          # One folder per page:
│       │                   #   Page.js, Desktop, Mobile, *.events.js, *.helpers.js, styles
│       ├── components/     # Modal, TrackCard, PlaylistCard, TrackSheet, ...
│       ├── layouts/        # Shell, header, footer, mini player
│       ├── routes/         # Router split into matcher / history / pipeline / view
│       ├── store/          # auth, player, ui stores
│       │   └── player/     # SleepTimer, StreamCache, PlaySync, AudioGraph, ...
│       └── services/api/   # Endpoint map + one service per API area
└── server/
    ├── index.js
    └── src/
        ├── routes/api/     # Route definitions
        ├── controllers/    # Thin request handlers
        ├── services/       # Business logic and DTO sanitizers
        ├── models/         # Mongoose schemas
        ├── middlewares/    # JWT, roles, validation, rate limits
        └── config/         # App, database and storage config
```

## Running locally

**Prerequisites:** Node.js 20+, MongoDB, and MinIO (or any S3-compatible store) for audio and images.

```bash
git clone https://github.com/zeccoboss/soniq-stream.git
cd soniq-stream

# 1. Server
cd server
cp .env.example .env        # then fill in the values (see below)
npm install
npm run dev                 # http://localhost:3500

# 2. Client (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```

The client reads its API address from `client/.env.development` (`VITE_API_BASE_URL`). Point it at your local server, for example `http://localhost:3500/api/v1`.

### Server environment variables

Copy `server/.env.example` and fill in real values. **Never commit `.env`.**

| Group          | Variables                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App            | `NODE_ENV`, `BASE_URL`, `CLIENT_BASE_URL`                                                                                                                  |
| Database       | `MONGODB_URI` (and `DATABASE_URI` for production)                                                                                                          |
| Auth           | `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`                                                                                                              |
| OAuth          | `GOOGLE_CLIENT_ID/SECRET/CALLBACK_URL`, `GITHUB_CLIENT_ID/SECRET/CALLBACK_URL`, `OAUTH_SUCCESS_REDIRECT`, `OAUTH_FAILURE_REDIRECT`                         |
| Storage (dev)  | `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_AUDIO_BUCKET`, `MINIO_IMAGE_BUCKET`, `MINIO_USE_SSL`                                                        |
| Storage (prod) | `B2_ENDPOINT`, `B2_REGION`, `B2_ACCESS_KEY`, `B2_SECRET_KEY`, `B2_TRACKS_BUCKET_NAME`, `B2_IMAGES_BUCKET_NAME`, `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET` |
| Email          | `MAIL_APP_PASSWORD`                                                                                                                                        |
| Seed admin     | `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_FULLNAME`                                                 |

## Deployment

- **Client:** Vercel. `vercel.json` rewrites `/api/*` and `/s/*` to the server so cookies stay same-site.
- **Server:** Railway, with the environment variables above.
- Both deploy from `main`.

## API overview

All routes live under `/api/v1`.

| Area                                  | Base path            |
| ------------------------------------- | -------------------- |
| Auth and OAuth                        | `/auth`, `/oauth`    |
| Current user                          | `/me`                |
| Users and profiles                    | `/users`             |
| Tracks, streaming, comments           | `/tracks`            |
| Playlists                             | `/playlists`         |
| Feeds and search                      | `/feeds`, `/search`  |
| Social (follow, followers, following) | `/social`            |
| Notifications                         | `/notifications`     |
| Reports and admin                     | `/reports`, `/admin` |

## Roadmap

- [x] Installable mobile app (Capacitor, Android first)
- [x] Offline listening
- [ ] Terms and Conditions and Support pages
- [ ] CDN in front of audio storage for faster first play outside the US

## License

ISC
