# Nova — architecture & module contract

This document is the source of truth for module boundaries. Every exported
signature listed here is a contract: other modules import it by name and must
compile against it exactly.

## Stack

| Layer     | Choice                                          | Why |
|-----------|-------------------------------------------------|-----|
| Framework | Next.js 15 App Router, React 19, TypeScript strict | One deployable, server components for first paint, route handlers for the API |
| Styling   | Tailwind CSS v4 (CSS-first `@theme`)            | Design tokens live in `globals.css`, no config file to drift |
| Data      | PostgreSQL + Prisma 6                           | Relational, transactional quota, boring and portable |
| AI        | Anthropic Messages API, server-side, streamed over SSE | The key never touches the browser |
| Payments  | Stripe Checkout + webhooks                      | PCI scope stays with Stripe |
| Auth      | First-party opaque session cookie + SHA-256 token in DB | No third-party dependency, works with anonymous-first funnel |
| Tests     | Vitest                                          | Fast, native ESM/TS |

## Non-negotiables

1. **The Anthropic key is server-only.** The browser talks to
   `/api/readings/:id/messages`, never to `api.anthropic.com`.
2. **The card is drawn on the server** with `crypto.randomInt` and persisted
   before it is returned. Clients cannot re-roll a reading.
3. **Quota is a database ledger** (`UsageDay`), consumed inside the same
   transaction that creates the message. A client counter is a display hint.
4. **Every list/detail route is scoped by `userId`.** No route takes an id and
   trusts it.
5. **Safety first.** Every inbound question passes `classifySafety`. A `crisis`
   classification bypasses the model's tarot persona entirely and returns a
   fixed care response.

## Identity model

Everyone gets a `User` row on first request (`isAnonymous: true`) so the
"no sign-up · takes 30 seconds" funnel still produces durable, server-owned
readings. Registering later **upgrades that same row** — `email`,
`passwordHash` are filled in and `isAnonymous` flips to `false`, so readings,
birth profile and subscription all survive.

Session cookie: `nova_session`, `httpOnly`, `sameSite=lax`, `secure` in
production, 90-day sliding expiry. The cookie carries `<sessionId>.<secret>`;
only `sha256(secret)` is stored, so a database leak cannot mint sessions.

---

## Module contract

### `src/lib/env.ts` — done

```ts
export function env(): ServerEnv          // validated, throws on misconfig
export function isDemoMode(): boolean     // no ANTHROPIC_API_KEY, or DEMO_MODE=1
export function isBillingConfigured(): boolean
export function resetEnvCache(): void     // tests only
```

### `src/lib/api.ts` — done

```ts
export class ApiError extends Error {
  static badRequest(msg?, details?): ApiError
  static unauthorized(msg?): ApiError
  static forbidden(msg?): ApiError
  static notFound(msg?): ApiError
  static conflict(msg?): ApiError
  static quota(msg?, details?): ApiError        // HTTP 402
  static rateLimited(msg?, details?): ApiError   // HTTP 429
  static notConfigured(msg?): ApiError           // HTTP 501
}
export function ok<T>(data: T, init?): NextResponse
export function fail(code, message, details?): NextResponse
export function handler(name, fn): fn            // wraps a route, catches ApiError
export function parseJson<T>(req, zodSchema): Promise<T>
export function parseQuery<T>(req, zodSchema): T
```

Route handlers **must** be wrapped:
`export const POST = handler("readings.create", async (req) => { ... })`

### `src/lib/db.ts` — done

```ts
export const prisma: PrismaClient
```

### `src/lib/utils.ts`

```ts
export function cn(...inputs: ClassValue[]): string   // clsx + tailwind-merge
export function formatRelative(iso: string, now?: Date): string  // "2h ago"
export function initials(name: string | null): string
```

---

### `src/lib/tarot/*` — owner: deck & draw

```ts
// deck.ts — all 78 cards, Rider–Waite–Smith structure
export const DECK: DeckCardDTO[]                 // length === 78
export const MAJORS: DeckCardDTO[]               // length === 22
export function cardBySlug(slug: string): DeckCardDTO | undefined
export function requireCard(slug: string): DeckCardDTO   // throws if unknown

// spreads.ts
export interface SpreadDef {
  id: SpreadId; label: string; description: string;
  count: number; positions: string[];            // positions.length === count
  premium: boolean;                              // three-card & cross are premium
}
export const SPREADS: Record<SpreadId, SpreadDef>

// draw.ts
export interface DrawnCardRef {
  slug: string; reversed: boolean; position: number; positionLabel: string | null;
}
export function drawSpread(spread: SpreadId, opts?: { reversalChance?: number }): DrawnCardRef[]
export function dailyDraw(userId: string, day: string): { slug: string; reversed: boolean }
export function openingLine(card: DeckCardDTO, reversed: boolean, topic: TopicId): string
export function toDrawnCardDTO(ref: DrawnCardRef): DrawnCardDTO
```

`drawSpread` uses `node:crypto` `randomInt` and never repeats a card within one
spread. `dailyDraw` is deterministic: `HMAC-SHA256(userId + day)` folded into a
deck index, so the same person sees the same daily card all day, and different
people see different cards.

Slugs: majors are kebab-case names (`the-fool`, `the-star`, `wheel-of-fortune`).
Minors are `<suit>-<rank>` with a zero-padded 2-digit rank where ranks are
`01`–`10`, `page`, `knight`, `queen`, `king` — e.g. `cups-03`, `swords-queen`.

`icon` is a lucide icon **export name** (e.g. `"Star"`, `"Flame"`). The client
resolves it through a whitelist map; unknown names fall back to `Sparkles`.

### `src/lib/astro/*` — owner: ephemeris

```ts
export interface ChartInput {
  birthDate: string;        // YYYY-MM-DD, local civil date
  birthTime: string | null; // HH:mm local, null when unknown
  timeUnknown: boolean;
  latitude: number; longitude: number;
  timezone: string;         // IANA
}
export function computeChart(input: ChartInput): ChartDTO
export function sunSignForDate(isoDate: string): ZodiacSign | null
export function moonPhaseAt(when: Date): { fraction: number; label: string; illumination: number }
export function snapshotFromChart(chart: ChartDTO | null, when: Date): AstroSnapshot
export function signOfLongitude(lon: number): ZodiacSign

export interface SignProfile {
  sign: ZodiacSign;
  element: "fire" | "earth" | "air" | "water";
  modality: "cardinal" | "fixed" | "mutable";
  ruler: string;
  essence: string;   // "bold, direct fire" — short, used in prompts
  voice: string;     // 1–2 sentences of reading-voice guidance
}
export const SIGN_PROFILES: Record<ZodiacSign, SignProfile>

// places.ts
export function searchPlaces(query: string, limit?: number): PlaceSuggestion[]
export function findPlaceExact(name: string): PlaceSuggestion | undefined
```

Local civil time → UTC uses `Intl.DateTimeFormat` with the IANA zone so
historical DST is handled correctly. When `timeUnknown`, assume 12:00 local and
set `timeKnown: false`, `rising: null`, and `house: null` on every placement.

### `src/lib/auth/*` — owner: identity

```ts
// session.ts  (all server-only; read/write cookies via next/headers)
export async function getSessionUser(): Promise<SessionUser | null>
export async function ensureUser(): Promise<SessionUser>   // creates anon user + sets cookie
export async function requireUser(): Promise<SessionUser>  // throws ApiError.unauthorized
export async function createSessionFor(userId: string): Promise<void>
export async function destroyCurrentSession(): Promise<void>
export const SESSION_COOKIE = "nova_session"

// password.ts  (scrypt from node:crypto — no native deps)
export async function hashPassword(plain: string): Promise<string>
export async function verifyPassword(plain: string, stored: string): Promise<boolean>

// mappers.ts
export function toSessionUser(user: User): SessionUser
```

### `src/lib/quota.ts` + `src/lib/ratelimit.ts` — owner: limits

```ts
export type QuotaKind = "question" | "reading";
export async function getEntitlements(userId: string): Promise<Entitlements>
export async function peekQuota(userId: string, kind: QuotaKind): Promise<{ allowed: boolean; entitlements: Entitlements }>
export async function consumeQuota(userId: string, kind: QuotaKind): Promise<Entitlements>  // throws ApiError.quota
export async function refundQuota(userId: string, kind: QuotaKind): Promise<void>

export interface RateLimitResult { ok: boolean; remaining: number; retryAfterMs: number }
export function rateLimit(key: string, opts: { limit: number; windowMs: number }): RateLimitResult
export function resetRateLimits(): void   // tests
```

`consumeQuota` must be atomic: a single `upsert` with an `increment`, then a
check against the plan allowance, inside `prisma.$transaction`.

### `src/lib/billing/*` — owner: money

```ts
// plans.ts
export const PLANS: PlanDTO[]                    // free, monthly, yearly
export function planFromPriceId(priceId: string | null): PlanCode
export function isPremiumStatus(status: SubscriptionStatus): boolean

// stripe.ts
export function getStripe(): Stripe                       // throws ApiError.notConfigured
export async function createCheckoutSession(args: {
  userId: string; email: string | null; plan: "monthly" | "yearly"; withTrial: boolean;
}): Promise<{ url: string }>
export async function createPortalSession(userId: string): Promise<{ url: string }>
export async function applyStripeSubscription(sub: Stripe.Subscription): Promise<void>
export async function handleStripeEvent(event: Stripe.Event): Promise<void>
```

### `src/lib/nova/*` — owner: the reader

```ts
export interface NovaContext {
  topic: TopicId;
  spread: SpreadId;
  cards: DrawnCardDTO[];
  astro: AstroSnapshot | null;
  displayName: string | null;
}
export function buildSystemPrompt(ctx: NovaContext): string
export function classifySafety(text: string): "none" | "sensitive" | "crisis"
export const CRISIS_REPLY: string
export interface NovaTurn { role: "user" | "assistant"; content: string }
/** Yields text deltas. Falls back to the local generator in demo mode. */
export function streamNova(args: {
  ctx: NovaContext; history: NovaTurn[]; question: string; signal?: AbortSignal;
}): AsyncIterable<string>
export function novaModel(): string
```

---

## HTTP API

All responses use the `{ ok, data | error }` envelope from `src/lib/api.ts`.

| Method | Path | Body / query | Data |
|---|---|---|---|
| GET  | `/api/health` | — | `{ status, db, time }` |
| GET  | `/api/auth/me` | — | `MeResponse` (creates an anonymous user if none) |
| POST | `/api/auth/register` | `{ email, password, displayName? }` | `MeResponse` |
| POST | `/api/auth/login` | `{ email, password }` | `MeResponse` |
| POST | `/api/auth/logout` | — | `{ signedOut: true }` |
| PATCH| `/api/profile` | `{ displayName?, timezone? }` | `SessionUser` |
| GET  | `/api/profile/birth` | — | `BirthProfileDTO \| null` |
| PUT  | `/api/profile/birth` | `{ birthDate, birthTime?, timeUnknown, placeName, latitude, longitude, timezone }` | `BirthProfileDTO` |
| DELETE| `/api/profile/birth` | — | `{ deleted: true }` |
| GET  | `/api/places?q=` | `q` (≥2 chars) | `PlaceSuggestion[]` |
| GET  | `/api/readings?limit=&cursor=` | — | `{ items: ReadingSummaryDTO[], nextCursor: string \| null }` |
| POST | `/api/readings` | `{ topic, spread?, question? }` | `ReadingDTO` — consumes a reading quota |
| GET  | `/api/readings/:id` | — | `ReadingDTO` |
| DELETE | `/api/readings/:id` | — | `{ deleted: true }` |
| POST | `/api/readings/:id/messages` | `{ question }` | **SSE stream** of `NovaStreamEvent` |
| GET  | `/api/daily` | — | `DailyCardDTO` |
| GET  | `/api/billing/plans` | — | `{ plans: PlanDTO[], configured: boolean }` |
| POST | `/api/billing/checkout` | `{ plan: "monthly" \| "yearly", withTrial?: boolean }` | `CheckoutSessionDTO` |
| POST | `/api/billing/portal` | — | `CheckoutSessionDTO` |
| POST | `/api/billing/webhook` | Stripe signed payload | `{ received: true }` |

SSE framing: `Content-Type: text/event-stream`, each event written as
`data: ${JSON.stringify(event)}\n\n`. The route emits `start`, then any number
of `delta`, then exactly one terminal `done` **or** `error`.

---

## UI kit contract — `src/components/ui/*`

Consumers import from `@/components/ui`. Barrel file re-exports everything.

```tsx
// Button.tsx
type ButtonVariant = "primary" | "outline" | "ghost" | "quiet" | "danger";
type ButtonSize = "sm" | "md" | "lg";
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;   // default "primary"
  size?: ButtonSize;         // default "md"
  loading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;    // rendered before children
}
export function Button(props: ButtonProps): JSX.Element

// Chip.tsx
interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean; icon?: React.ReactNode; as?: "button" | "span";
}
export function Chip(props: ChipProps)

// Badge.tsx
export function Badge(props: { tone?: "gold" | "solid" | "muted" | "danger"; children: React.ReactNode })

// Panel.tsx — glass surface
export function Panel(props: { className?: string; children: React.ReactNode; padded?: boolean })

// Field.tsx — icon + label + control row (matches prototype's FieldRow)
export function Field(props: {
  icon?: React.ReactNode; label: string; trailing?: React.ReactNode;
  hint?: string; error?: string; children: React.ReactNode;
})
export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>)

// Sheet.tsx — bottom sheet with backdrop, Esc + focus trap
export function Sheet(props: { open: boolean; onClose(): void; title?: string; children: React.ReactNode })

// Spinner.tsx
export function Spinner(props: { size?: number; className?: string })

// StarField.tsx — decorative, deterministic, aria-hidden
export function StarField(props: { count?: number; seed?: number })

// ScreenHeader.tsx
export function ScreenHeader(props: { onBack?(): void; center?: React.ReactNode; right?: React.ReactNode })

// Toast.tsx
export function ToastProvider(props: { children: React.ReactNode })
export function useToast(): { show(msg: string, tone?: "info" | "error" | "success"): void }

// Skeleton.tsx
export function Skeleton(props: { className?: string })

// EmptyState.tsx
export function EmptyState(props: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode })
```

Every interactive element must have an accessible name, a visible focus state,
and a ≥44px touch target.

## Client data layer — `src/lib/client/*`

```ts
// fetcher.ts  ("use client" safe, no server imports)
export async function apiGet<T>(path: string, init?: RequestInit): Promise<T>   // unwraps envelope, throws ApiClientError
export async function apiSend<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T>
export class ApiClientError extends Error { code: string; details?: unknown; status: number }
```

```ts
// src/components/providers/SessionProvider.tsx
export function SessionProvider(props: { initial: MeResponse | null; children: React.ReactNode })
export function useSession(): {
  me: MeResponse | null; loading: boolean;
  refresh(): Promise<void>;
  setMe(next: MeResponse): void;
}
```

## Routes (pages)

| Path | Purpose |
|---|---|
| `/` | Marketing landing → CTA into `/home` |
| `/home` | Topic picker, daily card, entry to draw |
| `/draw` | Shuffle + pick, POSTs `/api/readings`, redirects to the reading |
| `/reading/[id]` | Card reveal + streaming chat with Nova |
| `/journal` | Past readings, searchable |
| `/chart` | Birth details form + computed chart |
| `/profile` | Account, subscription, data export/delete |
| `/paywall` | Plans + checkout |
| `/sign-in`, `/sign-up` | Email + password, "continue as guest" |
