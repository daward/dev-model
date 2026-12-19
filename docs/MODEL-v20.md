# Engine notes — v0.20.0

The canonical specification is [model.ts](../model.ts); this is a change guide, not a complete re-derivation. The [v0.17 specification](MODEL-v17.md) and [v0.13 mathematical core](ca_mathematical_core.md) are historical documents. Their equations should not be assumed to describe every current mechanism.

## Current differences
- Requirements and code complexity replace logical coupling; see v0.17 and its subsequent notes.
- What/how channels have equal allocation weights.
- Scope change magnitude scales fixed signed distributions; 0 disables scope changes, not invalidation.
- Effective confidence decay equals the environmental rate times team size divided by ten. The aggregate existing/future confidence each decays exponentially in elapsed days absent acquisition; each what/how channel uses half the rate.
- Playground presets separate environment, codebase, process and capabilities. They are illustrative, not empirically calibrated. The default Waterfall and Agile scenarios use Senior capabilities. CA uses the Agile process and Continuously aligned capabilities (cheaper and more effective examination and resolution).
- Permissive delivery can leave unresolved problems. The release audit estimates remaining corrective building, not the full cost of discovering and resolving those problems or customer impact.
- Expenditure is in person-days; initial scope and useful investment are building units. Resource limits are multiples of initial building effort, not deadlines.
- Report results are generated from the compiled engine at build time and include exact source revision, engine hash, generation timestamp and configurations. Matched seeds make comparisons reproducible but do not establish external validity.

## Reproduction

Check out the source commit recorded in the report, run npm ci and npm run build, and inspect dist/reports. Historical results should not be attributed to a newer engine without rerunning them.
