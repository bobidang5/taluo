/**
 * Wire contract shared by route handlers and client components.
 *
 * These are *DTOs*, not Prisma models: ids are strings, dates are ISO-8601
 * strings, and nothing leaks a column the client shouldn't see. Every route
 * handler is responsible for mapping its Prisma rows into these shapes.
 */

export type TopicId = "love" | "career" | "myself" | "curious";
export type SpreadId = "single" | "three-card" | "cross";
export type PlanCode = "free" | "monthly" | "yearly";
export type ChatRole = "user" | "nova";

export type SubscriptionState =
  | "none"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused";

// ---------------------------------------------------------------- identity

export interface SessionUser {
  id: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
  timezone: string;
  createdAt: string;
}

export interface Entitlements {
  /** True for trialing or active paid subscriptions. */
  premium: boolean;
  plan: PlanCode;
  status: SubscriptionState;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  /** Server-computed, never trusted from the client. */
  questionsRemaining: number | null; // null === unlimited
  readingsRemaining: number | null;
  questionsPerDay: number;
  readingsPerDay: number;
}

export interface MeResponse {
  user: SessionUser;
  entitlements: Entitlements;
  birthProfile: BirthProfileDTO | null;
  /** Server capability flags so the UI can hide unconfigured features. */
  features: {
    billing: boolean;
    liveNova: boolean;
  };
}

// ---------------------------------------------------------------- tarot

export interface DeckCardDTO {
  slug: string;
  name: string;
  /** Roman numeral for majors, e.g. "XVII"; rank+suit label for minors. */
  numeral: string;
  arcana: "major" | "minor";
  suit: "wands" | "cups" | "swords" | "pentacles" | null;
  /** Icon key resolved to a lucide icon on the client. */
  icon: string;
  element: "fire" | "water" | "air" | "earth" | "spirit";
  uprightKeywords: string[];
  reversedKeywords: string[];
  /** One-paragraph meaning, upright. */
  upright: string;
  /** One-paragraph meaning, reversed. */
  reversed: string;
  /** Nova's first line when this card lands upright, per topic. */
  openings: Record<TopicId, string>;
}

export interface DrawnCardDTO {
  position: number;
  positionLabel: string | null;
  reversed: boolean;
  card: DeckCardDTO;
}

export interface ReadingDTO {
  id: string;
  topic: TopicId;
  spread: SpreadId;
  title: string | null;
  question: string | null;
  createdAt: string;
  updatedAt: string;
  cards: DrawnCardDTO[];
  messages: MessageDTO[];
  astro: AstroSnapshot | null;
}

/** Compact form used by the journal list — no messages, no card prose. */
export interface ReadingSummaryDTO {
  id: string;
  topic: TopicId;
  spread: SpreadId;
  title: string | null;
  createdAt: string;
  messageCount: number;
  cards: Array<{ slug: string; name: string; icon: string; reversed: boolean }>;
  /** First line of the person's first question, for recall. */
  excerpt: string | null;
}

export interface MessageDTO {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  /** Present when Nova stepped out of the tarot frame for a care response. */
  safety?: "none" | "sensitive" | "crisis";
}

export interface DailyCardDTO {
  day: string;
  reversed: boolean;
  card: DeckCardDTO;
  blurb: string | null;
}

// ---------------------------------------------------------------- astrology

export type ZodiacSign =
  | "Aries"
  | "Taurus"
  | "Gemini"
  | "Cancer"
  | "Leo"
  | "Virgo"
  | "Libra"
  | "Scorpio"
  | "Sagittarius"
  | "Capricorn"
  | "Aquarius"
  | "Pisces";

export type BodyId =
  | "sun"
  | "moon"
  | "mercury"
  | "venus"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune"
  | "pluto";

export interface PlacementDTO {
  body: BodyId | "ascendant" | "midheaven";
  /** Ecliptic longitude, 0–360°. */
  longitude: number;
  sign: ZodiacSign;
  /** Degrees within the sign, 0–30. */
  degree: number;
  /** Whole-sign house 1–12; null when the birth time is unknown. */
  house: number | null;
  retrograde: boolean;
}

export type AspectType =
  | "conjunction"
  | "sextile"
  | "square"
  | "trine"
  | "opposition";

export interface AspectDTO {
  a: PlacementDTO["body"];
  b: PlacementDTO["body"];
  type: AspectType;
  /** Deviation from exact, in degrees. */
  orb: number;
}

export interface ChartDTO {
  /** UTC instant the chart was cast for. */
  instantUtc: string;
  julianDay: number;
  /** False when the birth time was unknown and noon was assumed. */
  timeKnown: boolean;
  location: { name: string; latitude: number; longitude: number; timezone: string };
  placements: PlacementDTO[];
  aspects: AspectDTO[];
  /** Convenience accessors the UI leans on constantly. */
  sun: ZodiacSign;
  moon: ZodiacSign;
  rising: ZodiacSign | null;
  /** Counts by element/modality, for the "your mix" panel. */
  elements: Record<"fire" | "earth" | "air" | "water", number>;
  modalities: Record<"cardinal" | "fixed" | "mutable", number>;
}

/** The small slice of a chart that gets frozen into a reading. */
export interface AstroSnapshot {
  sun: ZodiacSign | null;
  moon: ZodiacSign | null;
  rising: ZodiacSign | null;
  /** e.g. "Moon in Scorpio, waning gibbous" */
  moonPhase: {
    /** 0 = new, 0.5 = full. */
    fraction: number;
    label: string;
    illumination: number;
  } | null;
}

export interface BirthProfileDTO {
  birthDate: string;
  birthTime: string | null;
  timeUnknown: boolean;
  placeName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  chart: ChartDTO | null;
}

export interface PlaceSuggestion {
  name: string;
  country: string;
  admin: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  population: number;
}

// ---------------------------------------------------------------- billing

export interface CheckoutSessionDTO {
  url: string;
}

export interface PlanDTO {
  code: PlanCode;
  label: string;
  priceLabel: string;
  cadenceLabel: string;
  /** e.g. "Save 50%" */
  badge: string | null;
  /** Marketing sub-line, e.g. "$4.99 a month". */
  note: string | null;
}

// ---------------------------------------------------------------- streaming

/**
 * Server-sent events emitted by POST /api/readings/:id/messages.
 * Each SSE `data:` line is one JSON object of this union.
 */
export type NovaStreamEvent =
  | { type: "start"; messageId: string; userMessageId: string }
  | { type: "delta"; text: string }
  | {
      type: "done";
      messageId: string;
      content: string;
      safety: "none" | "sensitive" | "crisis";
      entitlements: Entitlements;
    }
  | { type: "error"; code: string; message: string };
