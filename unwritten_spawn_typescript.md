# Statement of Work — Project Unwritten

**Version:** 1.4 · **Date:** December 2026 · **Status:** Final
> **Platform:** Spawn · **Language:** TypeScript · **Release target:** Development preview
> **Project:** Original browser game · **Public release:** Out of scope
>
> **Start here.** Build a new game in the existing Spawn world. Keep editable TypeScript in this source repository and deliver tested runtime files through the separate world checkout.

> **Director’s brief**  
> Start with something I want to touch. Let the first surprising thing I do with it suggest the next rule. When that rule works, go back and see what it just changed about everything I already knew. Follow the most interesting consequence, even when it takes the game somewhere you didn’t expect.
>
> Give one person the job of making a change and someone else the job of making the strongest case against it. Let them play. Show them excellent work in the same area. When our version loses, find the moment it lost and go back to that moment. Let me see each small victory in the live development world.
>
> Aim for a game whose first action a stranger understands in seconds and whose hundredth use of that same action would astonish them. Discover its name and what kind of game it became at the end.

## Overview

Build one original, replayable game. Let the behavior of each playable build suggest the next component. Leave the genre, setting, camera, rules and progression open until play reveals what fits. Keep a change when it creates a decision a player can demonstrate. Remove it when it makes the game less interesting, however polished it looks.

## Goals

- **SG1**: A new player can act immediately and find a reason to try again without reading a manual.
- **SG2**: Experienced players use early rules in ways the first prototype could never support.
- **SG3**: Each design decision can be traced from an observed moment through a competing idea to independent evidence.
- **SG4**: The owner can watch the game evolve on Spawn and resume a long run without losing its best version.
- **SG5**: Completion means a serious search has stopped producing worthwhile changes and the game works as a whole.

## Requirements

| ID | Requirement | Priority |
|---|---|---|
| SOW-REQ-001 | Confirm the existing agent, owner, editor grant, unpublished target and recoverable remote baseline before editing the designated development world. | Critical |
| SOW-REQ-002 | Build the game in strict TypeScript with a reproducible build and testable rules independent of Spawn. | Critical |
| SOW-REQ-003 | Select the first playable interaction by trying two materially different possibilities before choosing a direction. | High |
| SOW-REQ-004 | A fresh player can produce an intentional visible consequence within ten seconds of gaining control. | Critical |
| SOW-REQ-005 | Every discovery cycle selects its experiment from competing ideas grounded in the latest playable state. | Critical |
| SOW-REQ-006 | A retained gameplay change must demonstrably alter a decision involving an earlier component. | Critical |
| SOW-REQ-007 | The final game must demonstrate both a chain of three interacting rules and a later decision combining two distinct earlier effects. | Critical |
| SOW-REQ-008 | Demonstrate two viable approaches whose relative usefulness reverses under different reachable conditions. | High |
| SOW-REQ-009 | Independent reviewers judge actual play against the incumbent and a relevant external quality reference. | Critical |
| SOW-REQ-010 | Each retained change survives an integrated replay and each rejected experiment leaves the playable build intact. | Critical |
| SOW-REQ-011 | Deliver accepted increments to the development copy with traceable revisions and no public release. | Critical |
| SOW-REQ-012 | Preserve machine-readable replay, decision and recovery evidence across interruptions. | Critical |
| SOW-REQ-013 | Capture progressive visual evidence and verify the final build from a fresh hosted session. | Critical |
| SOW-REQ-014 | Resolve a meaningful attempt and support immediate replay with a different decision. | Critical |
| SOW-REQ-015 | Continue discovery until independent challenges fail to expose a worthwhile next change under the stopping rule. | Critical |
| SOW-REQ-016 | Ship a coherent identity and a short playable demonstration of the most unexpected discovered interaction. | High |
| SOW-REQ-017 | Pass the clean build, deterministic behavior tests and applicable room integration checks on the final revision. | Critical |
| SOW-REQ-018 | Commit reviewed source and push meaningful progress to the project’s GitHub origin periodically, keeping the Spawn development repository separate. | High |

## Reference Documents & File Locations

- [Matt Shumer’s original prompt](https://github.com/mshumer/Claude-of-Duty/blob/main/prompt.md) and [his explanation of the Gauntlet Loop](https://somethingbig.ai/gauntlet-loop) inform the review method. The reference project supplies no game content or design target.
- [Project setup](README.md), [Spawn access and recovery](spawn_auth.md) and [the connection check](prepare_unwritten.py) cover the development world and its checkout.
- **Game source** — use this repository and its GitHub origin, `https://github.com/FavurDev/spawn-test.git`, for TypeScript, tests, original assets and portable documentation.
- **Spawn runtime** — use the separate checkout identified in `spawn-target.json`. Read its current `AGENTS.md` and [Spawn’s agent guide](https://www.spawn.co/llms.txt). Keep the two Git destinations separate.

## Working Agreement

Use the designated development world once the previous editor has finished. Record its current revision, preserve unrelated content and retire the diagnostic panel in a reviewed commit when the first interaction is ready. Keep the world unpublished.

**Plan one experiment at a time.** Start with a question raised by the last playtest. The director chooses which question to pursue, a builder makes the change and an independent reviewer plays both versions. Rotate roles between experiments if useful. No one judges their own build.

Develop independent prototypes in parallel when practical. Give each reviewer the same challenge and keep earlier verdicts out of sight until they decide. Have one integrator combine changes to shared rules, replay the full game and push accepted builds to Spawn.

**Visual proof starts at first light.** Capture every visible phase before advancing. A missing required image or unplayed final build prevents completion. Keep the owner’s live copy playable throughout, even if the next experiment fails.

## Pre-Implementation Research

1. **Method.** The [published prompt](https://github.com/mshumer/Claude-of-Duty/blob/main/prompt.md) splits work by component and gives visual comparison to a separate critic. The [author’s follow-up](https://somethingbig.ai/gauntlet-loop) explains why the reference should be concrete, the reviewer should start cold and the work should continue while consequential gaps remain. Here the external comparison measures craft. A second comparison asks whether this particular game benefits.
2. **Connection.** Check the current Spawn target and editor access before transferring files. Continue prototyping locally if a remote check is unavailable.
3. **Starting point.** In the local `WORKBENCH.md`, record the date, verified editor and target, draft status, engine version, starting world revision and the first question to test. Keep credentials and raw account data out of the record.
4. **Existing world.** Identify which files provide the world’s terrain, lighting, camera and player controls. Check how the diagnostic panel is attached so removing it leaves these systems intact.
5. **Runtime.** Check installed Node, npm, TypeScript and available client versions. Verify the actual module shape, input authority, tick timing, session isolation, rendering, capture and diagnostics before writing the adapter. The world previously ran the Spawn 7 core. Follow its current engine reference.
6. **Spike.** Send one real input through the chosen adapter, reproduce its logical outcome headlessly and capture its visible effect on Spawn. Verify an independent reviewer can inspect the images. Record available tools and gaps in `WORKBENCH.md`.

## Spawn connection and recovery

Follow [the Spawn access guide](spawn_auth.md) to check the agent, owner, address, IDs, editor role and draft state against `spawn-target.json`. Resolve mismatches before sending changes to the world. Keep login codes and tokens out of chat and Git.

### Confirm access before development delivery

In the Spawn checkout, confirm a clean `main` branch and the expected origin. Fetch `main` and record its commit SHA. Review any changes since the last playtest. Keep the previous world revision available until the replacement passes the hosted checks.

### Engine and browser lessons

Read the checkout’s `AGENTS.md`. For this core use `spawn ref` or inspect the `page` field of `GET https://www.spawn.co/core/_/page` when the external CLI is unavailable. Use the world-specific SDK docs only where the engine advertises them. The previous delivery used emitted JavaScript, file paths as property names, exported `schema`, `starts` and `step`, and device-local UI state. Confirm those conventions against the current core before choosing new modules. Check how properties are attached. A successful upload alone does not show that the behavior is running.

Try the supported rendered client or an authorized browser. For browser playtests, use Playwright with installed Chrome in headed mode and a separate browser context for each player. Avoid hard-coded cache paths, fixed screen coordinates and time-only readiness checks. For frame-polled buttons, hold the pointer down across several rendered frames, release once and check an actual state transition or receipt. Test short clicks as a separate usability case.

Check the actual build and room at runtime. The URL query `?room=...` alone did not prove which session the engine inspected. A named room and the default development room can return different state. Match the observation to the same joined session. Only require two players for mechanics that rely on them. Separate contexts still require evidence of distinct identities.

## Project Structure

```text
unwritten_spawn_typescript.md
spawn_auth.md
prepare_unwritten.py
package.json
package-lock.json
tsconfig.json
src/
  core/                 rules, state transitions and replay
  systems/              components chosen during discovery
  presentation/         input cues, art and feedback
  spawn/                engine adapter and entry point
tests/                  behavior, integration and replay fixtures
dist/                   generated runtime output
discovery/
  cycles.jsonl          append-only decisions and evidence links
  systems.md            current dependency map and open questions
  replays/              sanitized inputs and expected results
  reviews/              comparisons, reference notes and rulings
visual-proof/
  README.md
  captures.json
  images/
WORKBENCH.md
README.md
RESULT.md
```

## Implementation Details

### Build and world boundary

Pin dependencies with npm. Implement `npm ci`, `npm run typecheck`, `npm run build` and `npm test`. Emit the engine’s verified format from TypeScript. Document the source-to-world mapping. Transfer only required runtime files, original assets and engine configuration to the separate checkout. Keep credentials, tests, review material, captures and local tooling out of the world.

### Core and replay

Give each experiment a reproducible starting condition and an ordered input trace. Inject randomness and time into rules. Record normalized logical outcomes, separating engine physics and network timing where necessary. A replay must expose the point where a different player decision changes what happens next.

### Systems and dependencies

Start with concrete rules. For each retained component record what the player can perceive, what changes it, what it affects and one consequence lost if disabled. Draw arrows between actual effects. An arrow must have a replay that changes when the upstream effect is removed. A feedback cycle is welcome if its update order and limits are explicit. Avoid a general plugin framework.

### Presentation and Spawn adapter

Translate real inputs to actions. Use host identity for shared mutations, isolate local feedback and clear per-attempt state on restart. Express the same logical outcome through the scene and the smallest useful interface. Keep debugging and experiment switches away from ordinary players.

### Decision history

Append a cycle record before starting work and append its resolution after comparison. Each record carries a stable cycle ID, parent build, observation, candidates, prediction, affected systems, replay, reviewer and result, current best revision and next question as applicable. Preserve failed ideas and the conditions that would justify reopening them. Keep entries short enough to read at the next handoff.

### Live workbench and recovery

Keep the first screen of `WORKBENCH.md` useful to the owner. Show the current development link, build ID, one thing to try, the last decision, a before/after pair and the question being tested now. On resume compare the saved revision, latest accepted record and live build. Resolve disagreement before writing. Resume the unfinished experiment without duplicating a push or discarding prior evidence.

### GitHub progress checkpoints

Use the game source repository on `main`. Its public GitHub origin is `https://github.com/FavurDev/spawn-test.git`. Commit a focused change after a meaningful tested milestone. Push after first light, at each completed milestone with new commits, before a planned pause and at final handoff. Between milestones, push at least every two accepted experiments. Skip empty commits and redundant pushes. Do not wait for the whole game to be finished.

Before each push, verify the repository, branch and destination. Inspect status and the staged diff. Include only reviewed game source, tests, original assets and public-safe documentation. Keep authentication data, world settings, raw captures and personal information local. Review the full outgoing history on the first push. Use `git push -u origin main` for the first push and `git push` once tracking is established. Confirm the remote SHA after success. Record it separately from the Spawn SHA in the local workbench.

If GitHub rejects a push, preserve the local commits and diagnose authentication, policy or divergence. Never force a push, change the remote, bypass branch protection or use the Spawn token with GitHub. Keep working locally and retry at the next safe checkpoint. Record unresolved delivery as such.

### Development delivery

Use the dedicated world checkout for each delivery. Recheck the remote tip, inspect the diff, stage only intended runtime paths and commit there. Push `git push origin main` from that checkout only. A GitHub checkpoint does not update the game. Leave Spawn publishing disabled. Compare the accepted remote SHA with the commit and verify the corresponding build on `@dev`. If available, use `spawn client join <verified-address>@dev --render cpu`, `spawn client where` and `spawn client players`. Close only your own test session with `spawn client leave`. Keep browser connection details private. Use the browser route above if the external CLI is unavailable. A failed or ambiguous push requires checking the remote before retrying.

## Creative Requirements

Build a game whose rules keep revealing new uses for things the player already understands. A small addition that changes three familiar decisions is especially valuable. When an older system suggests a new use for a newer one, follow that connection back down the dependency graph and play the result.

### The recurring question

**What did the player just try to do that the game was almost interesting enough to allow?**

Watch for hesitation, an improvised use, an unexplained failure, a tactic that always wins or a moment someone immediately wants to repeat. If no human is present, use an independently controlled agent and label it. Scripted inputs establish behavior. They cannot establish that someone enjoyed it.

Keep the first action accessible as the world grows. A later discovery should cause a player to reconsider something they learned in the opening seconds. Let the visual identity emerge from the most interesting behavior. A player should be able to recognize that behavior from a silent clip. Reserve the final title, premise and one-sentence pitch until the game has earned them.

### One discovery cycle

1. **Play the incumbent.** Perform a normal attempt and one deliberately strange attempt. Pick a concrete moment with a replay timestamp. Recover unresolved ideas from previous cycles. State what the player did, what they expected and what they could not yet do.
2. **Generate rivals.** Produce at least three genuinely different interventions. Look for a new rule, an interaction between distant systems, and a subtraction or inversion. Include a surprising idea from a fresh perspective. Reject cosmetic variants of the same answer. For each, finish the sentence *I used to always do X, but if this works I might do Y when Z happens.*
3. **Choose the most interesting test.** Prefer the proposal that creates the strongest dilemma, gives earlier actions new uses and leaves room for another discovery. Weigh those gains against explanation, control burden and risk to the current game. Compare the top two explicitly. If close, prototype both cheaply from the same parent. Do not award points for size or implementation effort.
4. **Build the smallest playable difference.** Write the predicted behavior and a way to disprove it first. If the idea depends on a missing capability, apply this same reasoning to that prerequisite. Give it a bounded test, build only what the parent needs, then return to the parent and play the combined change. Share completed dependencies. Break a circular dependency with a smaller playable experiment.
5. **Challenge it.** Run the two comparisons below. Test the new behavior under a changed starting condition unknown to the builder at selection time. Disable the new effect and repeat. If a new strategy, readable choice or meaningful reaction survives unchanged without it, find a stronger version or remove it.
6. **Keep, revise or discard.** A win has a demonstrated benefit in the changed situation, preserves the earlier strengths and clears the agreed craft test. Fix the largest observed gap first and retest while there is a new, falsifiable approach. On a tie prefer the simpler version. A loss returns to the best playable parent. Repeating an unchanged proposal with a new reviewer to shop for a win is prohibited.
7. **Deliver and recurse.** After a win, push the smallest tested increment to development, play it there and update the workbench. Reconsider *all* prior systems in light of the new one. After a loss, keep the lesson and choose the strongest remaining rival. In both cases the next cycle starts from the best confirmed build.

### The two comparisons

For complex changes, split the experiment into separately observable parts. Give each part its own builder, reference and fresh evaluator when capacity allows. Run the same comparisons serially with separate reviewers when capacity is tight. One failed part gets a focused repair. A collection of individual wins still has to win together.

**Does this change make our game better?** An evaluator who did not implement it plays both versions from comparable starts. Use local builds or isolated previews for experiments. Assign randomized A/B labels outside the builder’s control and withhold version order, changelog, author, predictions and other verdicts. Keep unmodified evidence separately. Give the reviewer the same objective and input guide for each. Ask for a preference, the exact turning point, the decision made differently, the worst regression and one way to disprove the verdict. Lock the response before revealing the key. For a consequential or disputed choice, obtain another fresh view in reversed order. If results disagree, test the disputed situation directly. An unresolved tie cannot justify more complexity.

**Does this aspect stand up to excellent work?** Once the problem is known, find a relevant public gameplay clip, official demonstration or playable reference. Choose a comparable moment such as recovery after a mistake, communicating cause in a crowded scene or the anticipation before a commitment. Log its URL, time range, date, why it is comparable, and one observable standard **before** judging the candidate. Inspect actual footage using available visual tools. Compare matched moments at normal speed and pause where the decision becomes readable. Ask which handles that aspect better and why. Keep iterating on the largest gap until ours wins or the predefined observable standard is met. Record ties and losses honestly. A local win never establishes superiority over an entire reference game.

For nonvisual work, use a reproducible threshold or invariant and a stress trace. Reuse an appropriate reference until the question changes. If video is unavailable, use inspected sequential frames or an accessible interactive example and disclose the substitution. Never infer motion quality from one still. Use neutral labels where possible. If a judge recognizes the source or already knows the versions, mark the review **informed**, seek a fresh comparison and corroborate with a withheld test. Require at least one genuinely blinded incumbent comparison for the signature interaction. Keep reference media out of the game and repository. Create original expression and assets.

### How the loop ends

There is no target number of features, phases or hours. Before considering closure, demonstrate a complete game, the interaction chain, the combined effects and the strategy reversal. Show an independent player making a discovery that the initial design did not specify. A missing obligation remains work.

Then try to overturn the claim that the game is finished. Run three consecutive challenges on the same best build, each with a fresh play trace and independent input.

| Challenge | The reviewer tries to find | Required experiment |
|---|---|---|
| First encounter | A missed opportunity, confusing consequence or curiosity the game ignores | Follow the most promising unexpected first action |
| Mastery | A dominant tactic, shallow repeat or unexplored combination | Play the strongest tactic against a counterexample and try a rule that changes the choice |
| Reinvention | A radically different use of the least connected systems | Try the strongest unused connection, inversion or removal |

For each, play the strongest plausible counterproposal or demonstrate from a trace why it duplicates a tried behavior or violates a fixed constraint. Revisit deferred ideas whose prerequisites now exist. Rejections require specific evidence. If any proposal wins, integrate it, **reset all three challenges** and continue. If a credible idea remains untested, investigate it. If the game still has a material defect, fix it. Only three unsuccessful challenges with no unresolved meaningful candidate justify creative saturation. This is a practical finding about this build, never proof that all possible games have been explored.

At the end of a session, leave one concrete next step in the workbench. Name the next experiment, the defect to fix or the challenge to attempt. If the game is ready, link all three final rulings.

## Visual Layout Requirements

Design for the actual Spawn viewport. Keep the play area dominant. At a desktop viewport and a narrower supported browser size, show the next actionable cue near its subject, keep the consequence visible through the action and keep essential controls clear of host chrome. Prefer visible changes in the world over permanent explanatory panels. Use shape, motion or text alongside color. Leave the project codename, experiment controls, review scores and build metadata out of the normal play surface.

## Visual Features

### A. Invitation

The first interactive state gives the eye one clear place to start. **A1** captures that cue before input. **A2** captures the first consequence in the same view. A cold player must be able to point to what their action changed.

### B. Discovery

The most important combined interaction has a readable cause, a moment of commitment and a distinct consequence. **B1** shows the alternative choices. **B2** shows the result. **B3** captures why the alternative becomes desirable under another condition. Include a short ordered sequence for timing.

### C. Return

Resolve an attempt in the game’s own visual language. **C1** shows what the player achieved or lost. **C2** shows a clean new opportunity reached by player input without refreshing the page. Persistent progress, if designed, must be distinguishable from stale attempt state.

## Error Handling Strategy

- **Connection failure.** Record which Spawn or Git operation failed and its sanitized status. Keep testing locally while resolving access. Never put credentials in arguments, remotes, screenshots or logs. A timeout does not justify rotating a key.
- **Changed remote or failed push.** Fetch and review before transfer. Never force push. On an ambiguous result, inspect remote revision and hosted build before retrying. Resolve engine errors against the cited file, line and reference. Restore a broken development build with a scoped forward correction preserving concurrent work.
- **Missing input, disconnect or stale event.** Ignore invalid or duplicate events without duplicate consequences. Return control after interruption. Never trust a client-supplied identity for shared effects. Keep prior state usable after a failed attempt to transition.
- **Missing evaluator, comparison or image.** Try another permitted observation method. Keep the candidate provisional when the required judgment cannot be made. Record the actual gap and continue independent work. No invented player quotes, scores or observations.
- **Interrupted playtest.** Save the last working revision, current experiment, strongest alternative and next action. Distinguish a pause for time or cost from an access problem, a reproducible defect or a completed game. A pause never establishes that the design is finished.

## Testing Requirements

**Headless.** Exercise the actual TypeScript rules for starting state, every retained transition, invalid actions, reset, repeated input, edge conditions and replay determinism. Run the same seed and input sequence twice and compare normalized results. Exercise alternate seeds or start states against invariants. For every dependency used as proof, test with and without its effect using the same inputs. Keep a regression case for each surprising interaction worth preserving.

**Integrated.** Replay a full attempt, a different approach and a second attempt after reset. Verify that an early action changes value in the new context. Check that rejected changes are absent from the active runtime. Test reconnection and fresh-room isolation where relevant. If a discovery depends on multiplayer, use two distinct authorized identities in one hosted room, observe shared effects and personal state from both sides, then test departure and rejoin. Two tabs with one identity cannot prove this.

**Hosted.** Open the accepted development revision in the Spawn client or an authorized browser. Confirm the room and build, play through the actual controls and compare the observed consequences with the replay. Inspect the game and browser logs for new errors. Verify the final draft status without publishing or changing access.

## Visual Verification Protocol

Capture the first playable interaction, every visibly changed phase, each distinct scene and A1 through C2 in `visual-proof/`. In `visual-proof/README.md`, describe the inputs, UTC timestamp, viewport, build ID and visible result for each image. Index the files in `visual-proof/captures.json` in playback order so another tester can reproduce the sequence. Keep early comparisons separate from the final demonstration. Recapture affected scenes after fixes and verify that the final images show the delivered build.

## Implementation Phases

Choose one component at a time from playtest evidence. Phase 3 repeats for as long as a credible change could improve the game. Use the three challenges to decide when to move on to the final identity and polish pass.

### Phase 1 — Fresh connection and first light

Verify the target, preserve the previous revision and try two tiny, different interactions. Let an independent player compare them. Put the stronger interaction on Spawn immediately after the basic checks. Exit with a fresh hosted input, its visible effect, the first capture pair, a replay and a clear reason to keep this seed.

### Phase 2 — Find the first surprise

Apply the recurring question. Keep the first new component that changes how someone uses the seed. Test the pair together and separately. Exit with a hosted build and a replay where the new outcome disappears on removal. The next phase begins from the unanswered question raised by that replay.

### Phase 3 — Keep discovering

Repeat the entire cycle. Run independent work on separable components when capacity permits, then judge their combination again. Periodically play end to end, remove anything that distracts from the best decision and look for neglected connections. The chain and reversal are minimum evidence of depth. Reaching them starts the search for reasons to keep going. Exit only on the documented three-challenge result.

### Phase 4 — Find the game’s identity

Have a fresh player describe what they did, what surprised them and what they want to try next. Name the game after the experience they actually had. Unify the art, controls, pacing and feedback. Remove debug affordances. If this pass reveals a worthwhile change, return to Phase 3 and repeat the challenges against the changed behavior. Exit on a clean build, final hosted playthrough, review and evidence sweep.

At the end of each phase, play the whole build from a fresh start. Check whether the first action still makes sense, whether the new decision is visible and whether the strongest earlier strategy still has a place. Fix any regression before choosing another component.

## Acceptance Criteria

- [ ] The initial Spawn preflight confirms the authorized editor, draft and recoverable starting revision (SOW-REQ-001). [method:artifact_review; check:inspect the sanitized identity, owner, target, grant, publication and Git baseline evidence]
- [ ] The reviewed runtime is generated from the strict TypeScript project (SOW-REQ-002). [method:source_review; check:trace the build mapping from entry point to deployed files]
- [ ] Two playable starting interactions were compared before choosing the seed (SOW-REQ-003). [method:artifact_review; check:inspect competing traces and the initial verdict]
- [ ] A fresh player produces an intentional visible result within ten seconds of control (SOW-REQ-004). [method:visual_review; check:inspect the timed A1 and A2 sequence]
- [ ] Discovery choices follow play of the current best build (SOW-REQ-005). [method:artifact_review; check:trace each cycle from parent observation through rivals to its prediction]
- [ ] Removing each retained gameplay addition changes its claimed decision (SOW-REQ-006). [method:test; check:run paired replay fixtures for each claimed effect]
- [ ] Three rules interact in a causal chain (SOW-REQ-007). [method:test; check:break each link in the chain and compare the resulting state]
- [ ] Two earlier effects combine to change a later choice (SOW-REQ-007). [method:test; check:compare both effects together against each acting alone]
- [ ] Two viable approaches exchange advantage under reachable conditions (SOW-REQ-008). [method:artifact_review; check:compare the four outcomes of two approaches in two conditions]
- [ ] The signature interaction won a blind comparison against its predecessor (SOW-REQ-009). [method:artifact_review; check:inspect the independent locked ruling and subsequently revealed A/B key]
- [ ] Each retained experiment has a relevant external comparison or objective invariant for nonvisual work (SOW-REQ-009). [method:artifact_review; check:trace standards and judgments to inspected examples or test traces]
- [ ] The integrated build preserves the established interactions after selection (SOW-REQ-010). [method:test; check:run retained regressions against the final runtime]
- [ ] The development revision history reflects accepted playable increments with publication unchanged (SOW-REQ-011). [method:artifact_review; check:match accepted builds to remote revisions and inspect publication state]
- [ ] A fresh reviewer can identify the current best build and next action from the saved records (SOW-REQ-012). [method:artifact_review; check:reconcile the workbench with the decision log and hosted revision]
- [ ] The final hosted game shows a readable combined consequence (SOW-REQ-013). [method:visual_review; check:inspect B1 through B3 on the same development revision]
- [ ] The player can begin another attempt after resolution without reloading (SOW-REQ-014). [method:visual_review; check:inspect the transition from C1 to C2 after player input]
- [ ] All three independent challenges left no credible untested improvement on the best build (SOW-REQ-015). [method:artifact_review; check:inspect challenge evidence and deferred candidates since the last gameplay change]
- [ ] An independent player can reproduce the signature interaction using the final game’s controls (SOW-REQ-016). [method:artifact_review; check:compare the player trace with the named game and demonstration in README.md]
- [ ] The project follows the specified source and evidence structure (SOW-REQ-002). [method:source_review; check:inspect required folders and runtime boundary]
- [ ] A clean dependency install, typecheck and build succeed (SOW-REQ-017). [method:test; check:inspect final npm ci and typecheck and build process exits]
- [ ] The automated suite finishes with zero failures and no missing required cases (SOW-REQ-017). [method:test; check:inspect the final npm test report and case inventory]
- [ ] The final development build is playable in a fresh hosted session without new runtime errors (SOW-REQ-017). [method:artifact_review; check:inspect the session trace and diagnostics including any required multiplayer checks]
- [ ] Visual proof covers first light, visible phases, every scene and every lettered feature (SOW-REQ-013). [method:visual_review; check:open the indexed captures and verify current build bindings for final states]
- [ ] Periodic GitHub source checkpoints are traceable independently of the hosted revisions (SOW-REQ-018). [method:artifact_review; check:compare checkpoint records with the confirmed remote GitHub commits and the separate Spawn revision history]

## Design Decisions

### [SOW-ADR-001] Stable goals and an open design

**Status**: Accepted  
**Decision**: Hold the game to behavioral outcomes while selecting the next rule during play.  
**Rationale**: The project can test whether early actions gain new uses without committing to a genre or a list of mechanics.

### [SOW-ADR-002] Compare individual changes and replay the whole game

**Status**: Accepted  
**Decision**: Use blind comparisons to select individual changes. Test the combined result in a full playthrough.
**Rationale**: A new ability can feel better in isolation yet erase an interesting choice later in a round. Both tests matter.

### [SOW-ADR-003] One live development world

**Status**: Accepted  
**Decision**: Keep experiments off the shared baseline until tested and give one integrator responsibility for development delivery.  
**Rationale**: [Spawn’s guide](https://www.spawn.co/llms.txt) describes how changes reach active rooms. Small traceable pushes let the owner play along and preserve recovery options.

## Risk Assessment

1. **Feature accumulation** — High likelihood, high impact. Demand a changed player choice and try removal before retaining a rule.
2. **Review bias** — High likelihood, high impact. Hide provenance, lock judgments, disclose recognition and test a withheld situation.
3. **Premature closure** — Medium likelihood, high impact. Preserve unresolved proposals and separate resource exhaustion from creative saturation.
4. **Endless iteration** — High likelihood, medium impact. Keep one current experiment, save playable checkpoints and record the next question when time runs out.
5. **World conflict** — Medium likelihood, high impact. Check the remote before each scoped push and stop on concurrent edits.
6. **Evidence drift** — Medium likelihood, high impact. Bind final tests and images to the delivered build after all repairs.

## Open Questions & Assumptions

| ID | Question | Status |
|---|---|---|
| SOW-OQ-001 | Who chooses the final game and its component list? | RESOLVED |
| SOW-OQ-002 | Which world receives the game builds? | RESOLVED |

### Resolved

#### [SOW-OQ-001] Creative authority

**Status**: RESOLVED  
**Question**: Who chooses the final game and its component list?  
**Impact**: Preselecting the game would invalidate the experiment.  
**Resolution**: The design team selects components from playtest evidence and names the finished experience in the final phase.

#### [SOW-OQ-002] Shared world

**Status**: RESOLVED  
**Question**: Which world receives the game builds?
**Impact**: Concurrent pushes could overwrite another writer’s work.
**Resolution**: Deliver changes only to the authorized development copy identified in `spawn-target.json`. Preserve world history and leave public release for a separate decision.

## Appendices

### Reusable briefs

**Director, at the start of every cycle**  
Read the last confirmed build and play it before reading the wish list. Find the instant an interesting choice almost happened. What could make a player change their mind there? Find a serious rival to your favorite idea. Give the builder a question they can answer in one playable difference.

**Builder**  
Show the new choice as early as possible. Save the input sequence that proves it. Try to break a favorite old tactic and explain what takes its place. Give the evaluator playable material without your sales pitch.

**Judge, in fresh context**  
Play A and B. Commit to A, B, a tie or insufficient evidence. Point to the exact input or frame that changed your mind. What did you do differently? What did the stronger version lose? Give one test that might reverse your verdict. Do not guess which version is newer.

**Integrator**  
Replay the whole attempt. Ask whether the best moment survives everything around it. Save the winning revision, show the owner how to reach that moment and make the next question visible.

### Final handoff

`README.md` gives the discovered title, one-sentence premise, controls, reproducible build, development route and a short sequence to reach the surprising interaction. `RESULT.md` gives the verdict, delivery mode, starting and final revisions, evidence index, kept and discarded choices, strongest remaining objection, challenge results, test totals and limitations. Include the earliest clip or frame that foreshadowed the final game and the final moment it grew into.

## Document Control

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-14 | Initial TypeScript discovery run for Spawn with independent comparisons, iterative delivery and a tested stopping rule. |
| 1.1 | 2026-12-14 | Independent startup, protected login reuse, dedicated Git checkout, recovery steps and hosted playtest lessons. |
| 1.2 | 2026-12-14 | Existing source repository, public-safe GitHub checkpoints, separate Spawn delivery. |
| 1.3 | 2026-12-14 | Consolidate game setup instructions and use the root Spawn target settings. |
| 1.4 | 2026-12-14 | Focus the brief on game design, independent playtesting and Spawn delivery. |
