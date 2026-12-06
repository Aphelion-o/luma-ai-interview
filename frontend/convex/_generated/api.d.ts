/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assessmentData from "../assessmentData.js";
import type * as candidate from "../candidate.js";
import type * as coding from "../coding.js";
import type * as gemini from "../gemini.js";
import type * as grading from "../grading.js";
import type * as mcq from "../mcq.js";
import type * as personality from "../personality.js";
import type * as resume from "../resume.js";
import type * as rounds from "../rounds.js";
import type * as seed from "../seed.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assessmentData: typeof assessmentData;
  candidate: typeof candidate;
  coding: typeof coding;
  gemini: typeof gemini;
  grading: typeof grading;
  mcq: typeof mcq;
  personality: typeof personality;
  resume: typeof resume;
  rounds: typeof rounds;
  seed: typeof seed;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
