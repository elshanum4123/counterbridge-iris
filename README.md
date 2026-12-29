# CounterBridge — IRIS 5 Hackathon entry

Two-way sign communication for the counters where signing most often breaks down:
small food stalls (warung), clinics, schools and service desks in Indonesia.

- **Customer signs** to the camera (or uploads a clip) → Sign-Speak **IRIS 5**
  (`POST /v1/sign/translations`, model `iris.5.glance`) → giant high-contrast
  English text + spoken voice for staff.
- **Staff replies** by tapping a bilingual (EN–ID) phrase board, calling a queue
  number, showing a price, or typing → Sign-Speak avatar
  (`POST /v1/sign/generations`) signs it back on video, with big text + speech.
- **Works when the API doesn't:** phrase board, big text and browser speech need
  no network, so the counter never goes silent.
- API key lives only on the server; judges open the link and test free.
  Every API call's `request_id` is shown in the in-app technical log.

## Run
```bash
SIGN_SPEAK_API_KEY=sk-... node server.js   # http://localhost:8787
npm test
```
Deploy anywhere Node ≥18 runs (Render/Railway/Fly/VPS); set `SIGN_SPEAK_API_KEY`
(and optionally `IRIS_MODEL=iris.5.view`, `PORT`) in the host's env vars.
Keep the live link free for judges through 5 Jan 2027.

## Submit checklist (deadline 1 Jan 2027 11:59 WIB)
- [x] Create API key in portal (cah bengkok account, $100 credit; key `counterbridge-v1` created 29 Dec 2026, installed as Render env var) — never in chat/repo
- [x] Live test 29 Dec 2026: recognize sample ASL clip `slrtx_08fe3bb0903d406d851d94f915b39ae6` completed with real transcript; produce avatar phrase `slggen_f489849d2c204281839b2ea3decc6c2a` completed with video
- [x] Deploy: https://counterbridge-iris.onrender.com (Render free, key in host env only), `/api/health` shows `api_key_configured:true`, model `iris.5.glance`
- [ ] Demo video ≤3 min, English narration, screen recording (no face/voice of owner)
- [ ] Submit form: live link + video + API integration description below

## API integration description (for the form)
CounterBridge uses both Sign-Speak directions meaningfully. Recognition:
browser records/uploads a signing clip (or taps the sample ASL clip), our
server forwards it to `POST /v1/sign/translations` with IRIS 5
(`iris.5.glance`; inline `input.data` + `content_type` for uploads,
`input.url` for the sample), polls `GET /v1/sign/translations/{id}`, and
renders the transcript as giant text + TTS.
Production: staff phrase/queue/price/custom text goes to
`POST /v1/sign/generations` (`model: slg.3.md` resolved from `GET /v1/models?modality=slg`, `input: {text}`); polling
returns `output.url`, the avatar video that plays for the customer.
Server-side key only (host env var), per-IP rate limit, 25 MB inline cap,
Idempotency-Key per create, and an in-app log of every job id
(`slrtx_…` / `slggen_…`) for technical verification.
