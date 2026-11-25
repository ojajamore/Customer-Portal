# Dogfood Report — Public Feedback Forms on Phone

Date: 2026-11-23

## Context

The user tested `https://yvos-feedback.pages.dev` on a real phone and supplied eight screenshots in `images/`. The screenshots were analysed with local OCR because direct image input was unavailable in this session.

## Environment

- App: Cloudflare Pages deployment `yvos-feedback`, branch `main`
- User agent: real phone browser; exact model/version not captured
- Network: mobile data
- Admin verification: Tailnet at `https://mo-lenovo.tailc2c0a0.ts.net:8443`

## Findings

### Critical — Turnstile success did not unlock submit

Several screenshots showed the Cloudflare widget in `Success!` state while the form still said `Waiting for the security check to finish.` Tapping send then produced `Please complete the security check before sending.`

Evidence:

- `images/WhatsApp Image 2026-11-23 at 9.20.59 AM (1).jpeg`
- `images/WhatsApp Image 2026-11-23 at 9.20.59 AM (2).jpeg`
- `images/WhatsApp Image 2026-11-23 at 9.20.59 AM (3).jpeg`
- `images/WhatsApp Image 2026-11-23 at 9.20.55 AM (1).jpeg`

Root cause: the app relied only on the Turnstile JavaScript callback. On mobile, the challenge completed but the callback was missed, leaving the React token state empty.

Fix: `customer/src/components/Turnstile.tsx` now also polls `turnstile.getResponse()` while the widget is mounted.

### High — Photo selection failed on mobile

Selecting a photo produced `This browser cannot save photos in the required format.` The browser could read the image but could not encode the canvas output as WebP.

Evidence:

- `images/WhatsApp Image 2026-11-23 at 9.20.55 AM.jpeg`
- `images/WhatsApp Image 2026-11-23 at 9.20.55 AM (1).jpeg`
- `images/WhatsApp Image 2026-11-23 at 9.20.59 AM (3).jpeg`

Root cause: `customer/src/lib/images.ts` required `canvas.toBlob(..., 'image/webp')` to return a WebP blob.

Fix: when WebP encoding is unavailable, the original accepted file is used. The backend already validates and re-encodes images to WebP.

### Critical — Submit blocked by browser Private Network Access

After the first two fixes, photos attached but submit failed with `We could not reach us right now. Your answers are saved on this device.`

Remote Playwright against the deployed Pages URL captured:

`Access to fetch at 'https://mo-lenovo.tailc2c0a0.ts.net/api/public/categories' from origin 'https://e6973f66.yvos-feedback.pages.dev' has been blocked by CORS policy: Permission was denied for this request to access the 'local' address space.`

The same applied to `/api/public/submissions`. CORS headers and the baked `VITE_API_ORIGIN` were verified as correct; the browser was refusing a public-to-private request because the Tailnet host resolves to a private address.

Fix: `customer/functions/api/[[path]].ts` proxies `/api/*` server-side from Cloudflare Pages to Tailscale Funnel using the `API_UPSTREAM_ORIGIN` Pages secret. Production builds now leave `VITE_API_ORIGIN` empty so all browser API calls are same-origin.

### High — Phone photos exceeded the backend dimension limit

After the WebP fallback, photos attached but submit returned `Image dimensions exceed the limit`.

Root cause: when WebP encoding was unavailable, the fallback returned the original full-resolution phone photo. The backend rejects images above `maxEdgePixels`.

Fix: `customer/src/lib/images.ts` now downscales to the contract target edge and re-encodes to JPEG when WebP is unavailable. The backend still re-encodes to WebP.

### High — Retry reused a consumed Turnstile token

After a failed submit, retrying returned `Turnstile verification failed`.

Root cause: the backend verifies Turnstile before validating images, so a `413` response still consumes the token. The client only cleared and re-rendered the widget after `403`.

Fix: `customer/src/routes/SubmissionPage.tsx` now clears and re-renders the Turnstile challenge after any backend error.

### Not a defect — Landing page and form fields

`images/WhatsApp Image 2026-11-23 at 9.21.00 AM.jpeg` showed the landing page rendering correctly. Other screenshots showed all four form types, counters, required markers, select controls, photo input, privacy notice, and submit button rendering as expected.

## Verification

- `npm run build` in `customer`: passed.
- Mobile-viewport Playwright test with a mocked Turnstile API and forced non-WebP `canvas.toBlob`:
  - `turnstile_polling_ok=True`
  - `image_fallback_ok=True`
  - `unsupported_format_error_absent=True`
  - `page_errors=0`
- Remote Playwright against the proxy deployment with a mocked Turnstile token:
  - Submit reached `https://f35fd6a4.yvos-feedback.pages.dev/api/public/submissions`
  - HTTP `403` with `Turnstile verification failed` for the invalid test token
  - `symptom_present=False` for the `503` network error
- Large-image test with forced non-WebP encoding:
  - `prepared_type=image/jpeg`
  - `prepared_width=1600`, `prepared_height=1067`
  - `dimension_fixed=True`
- Retry test after a mocked `413`:
  - `initial_render_count=1`, `final_render_count=2`
  - `token_reset_after_413=True`
- Redeployed to Cloudflare Pages:
  - Deployment: `3cdf6c75-79d6-42fa-af65-c2494b88cfb7`
  - URL: `https://3cdf6c75.yvos-feedback.pages.dev`
  - Branch: `main`
- Network-retry hardening:
  - `customer/src/lib/api.ts` retries network failures once with a 20-second per-attempt timeout.
  - `customer/functions/api/[[path]].ts` returns `502 UPSTREAM_UNAVAILABLE` if the upstream fetch throws.
  - Deployed as `0b02c510.yvos-feedback.pages.dev`.
- Full-spec four-form rollout:
  - 23 supplied categories, free-text store location, conditional questions, and contract-driven validation.
  - Migrations applied; Strapi exposes `formType`, `submittedAt`, `storeLocation`, and `fieldValues`.
  - Remote Playwright submitted all four form types with a mocked Turnstile widget and reached `/confirmation` with no page errors.
  - Deployed as `de881c1a.yvos-feedback.pages.dev` with asset `index-BgSSv2A7.js`.
- OjajaMore refinements:
  - Live 400s traced to forbidden `feedbackCategory` on `missing_product` and `product_suggestion`; client now omits it.
  - Shared contact/follow-up questions removed; store location is the only shared question.
  - Option labels sit closer to radio/checkbox controls.
  - Public UI now uses the OjajaMore logo, white, and `#4B0082`.
  - Deployed as `111da786.yvos-feedback.pages.dev` with asset `index-CcMKRL9-.js`.
- Manager refinements:
  - Radio-option left padding restored to `12px` via a specificity-safe selector.
  - Active `Other` category added; public API now returns 24 categories.
  - Admin login, sidebar, and Ant Design theme now use OjajaMore branding.
  - Stored answer keys, option values, and category UUIDs now render as readable text.
  - Customer deployed as `800d54ca.yvos-feedback.pages.dev` with assets
    `index-BKr0c1Dd.js` and `index-sR-_bY_I.css`; admin gateway rebuilt.

- Mobile and rating refinements:
  - All customer pages fit 320–768px viewports with no horizontal overflow.
  - Selecting star 4 fills stars 1–4; idle stars are much lighter and stars/group titles are larger.
  - Duplicate rating item labels and the redundant `Visit` heading are gone.
  - Checkout type and visit photo upload are removed; product photo upload remains.
  - Customer deployed as `91d8da86.yvos-feedback.pages.dev` with assets
    `index-DAvWzqHN.js` and `index-CwOBnu-b.css`.

## Remaining

- `T219`: user needs to re-test `https://yvos-feedback.pages.dev` on a real phone over mobile data with a real Turnstile challenge and confirm both the original fixes and the full-spec forms.
