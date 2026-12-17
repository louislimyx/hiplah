---
trigger: model_decision
description: Apply ONLY when finishing a net-new user-facing feature, adding a new route, pillar, or database table, or changing quotas, pricing, security boundaries, or brand positioning. Do NOT apply for bugfixes, CSS/spacing polish, copy micro-tweaks, refactors, dependency bumps, or intermediate WIP passes of a multi-pass feature.
---

# Product paper sync (`docs/PRODUCT_PAPER.md`)

The product paper is the verified ground truth for builders and investors. It drifts when features ship
without an update, and it rots when agents rewrite it on every small change. Both are failures.

## Triggers (update the paper)
- A net-new user-facing capability is complete and working on `dev` (not half-built).
- A new route, pillar, or schema table/column that users or security depend on (new migration number).
- Quota/limit changes (`src/lib/quotas.ts`, `MAX_PLAN_DAYS`, `planImport.ts` caps), pricing/monetization,
  security boundaries (RLS, grants, RPC exposure, cookie/PIN model), or brand positioning/headline copy.

## Non-triggers (do NOT edit the paper)
Bugfixes, CSS/spacing/visual polish, copy micro-tweaks, refactors, renames without behavior change,
dependency bumps, performance tuning with no user-visible change, and intermediate WIP passes.
If unsure (especially mid-feature), do not edit. Add one line to your final summary instead:
`Product paper: update §<section> once <feature> settles.`

## How to update (surgical only)
1. Verify against code first: read the actual route/component/migration and cite real names, paths, numbers.
   Never document intended behavior that the code does not implement.
2. Edit only the affected section(s):
   | Change | Section |
   | :--- | :--- |
   | Feature behavior, routes, components | §3 Product Suite & Feature Architecture (+ pillar table) |
   | New end-to-end flow | §5 User Journeys (only if a journey materially changes) |
   | Stack, schema, media pipeline, auth/security | §6.1-§6.4 (bump the `001` through `NNN` range in §6.2) |
   | Design system / navigation rules | §7 |
   | Limits, economics, pricing | §8 |
   | Resolved debt, new gaps, verification notes | §9 (move fixed items out of §9.3) |
   | Shipped roadmap items | §10 (mark done or move out of Now/Next) |
3. Keep the existing heading structure, tone, and table formats. Do not rewrite, reorder, or "tighten"
   untouched sections. No em-dashes (use `-`, `·`, `:`).
4. If the change contradicts `docs/UX_FLOW_REDESIGN.md`, flag it in the summary rather than editing both silently.
5. In your summary, list which sections changed and why (one line each).

Full release-time drift audit: `release-dev-to-prod` skill.
