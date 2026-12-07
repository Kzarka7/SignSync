# Purdoy — FSL conversation assistant (frontend prototype)

Frontend-only prototype for the capstone project. No ML, no backend, no auth,
no database — every data source is either a static mock JSON file or a mocked
service that mimics the shape of the real integration to come.

## Stack
  
- React 18 + TypeScript + Vite
- React Router v6
- Zustand (session state)
- Tailwind CSS
- lucide-react (icons)

## Architecture: the "swap seam" pattern

Every piece of data or real-time state flows through a service module in
`src/services/`. Components never call `fetch`, open a `WebSocket`, or touch
a camera API directly — they call a service function or a hook that wraps
one. That's the seam where mocks get replaced by real integrations later,
with no component changes required.

```
src/services/
  api/            REST-shaped calls (phrases, device snapshot). Each
                  checks VITE_USE_MOCKS and returns local JSON or calls FastAPI.
  historySync.ts  History + corrections: local copy synced to /api.
  ws/             translationSocket.ts defines ITranslationSocket. Today,
                  MockTranslationSocket emits the demo conversation on an
                  interval. Later, RealTranslationSocket opens a native
                  WebSocket to the FastAPI /ws/translate endpoint. Same
                  interface either way.
  media/          cameraService.ts defines ICameraDetectionService. Today,
                  a mock nudges device status on an interval. Later, a
                  MediaPipe Holistic pipeline maps landmark results into
                  the same DeviceStatus shape and calls the same callback.
```

`src/types/` doubles as the informal API contract — `ConversationMessage`,
`ConversationSession`, `DeviceStatus`, `QuickPhrase`, `SavedSession` are the
shapes both the mocks and the future FastAPI responses must satisfy.

## Data: what is real and what is still mocked

- **History and sign corrections are always real.** They are saved in the
  browser first and synced to the backend's SQLite store
  (`/api/sessions`, `/api/corrections`) by `src/services/historySync.ts`,
  independent of `VITE_USE_MOCKS`. Writes made while the backend is down are
  queued and replayed on the next sync; data saved before the server existed
  is uploaded on the first sync.
- **`VITE_USE_MOCKS` now only affects** the quick-phrase list
  (`phrasesService.ts`) and the initial device-status snapshot
  (`deviceService.ts`). Live camera, hands, light, microphone, speaker and
  recognition-server status come from real sources.
- Settings: recognition and speech settings and Display/Developer
  preferences are per-device (localStorage). The old `/api/settings` mock
  was removed.

## Running locally

```
npm install
npm run dev
```

## Folder map

```
src/
  types/        Shared TS interfaces (the API contract)
  mocks/        Static JSON standing in for backend responses
  services/     api / ws / media - the swap seam described above
  hooks/        useDeviceStatus, useTranslationStream, useAsync, ...
  store/        Zustand store for the live session (timer, active state)
  components/   layout/, shared/, dashboard/, live/, history/, resources/, settings/
  pages/        One page component per route, composed from the above
```
