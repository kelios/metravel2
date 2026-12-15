## Why

Removing answer keys from public quest steps currently turns a missing rule into free input. Players need reliable feedback and server-confirmed rewards across offline retries and sign-in.

## What Changes

Use public input metadata and step checks, store submitted strings and reconcile completion with server progress. Expire old cached keys. Keep fresh legacy payloads usable during the coordinated rollout.

## Capabilities

### New Capabilities

- `quest-answer-verification` — public steps, verification, pending progress and confirmation.

### Modified Capabilities

## Impact

Quest API, wizard, print, offline storage, telemetry and five locales on web and native. Backend #4232 controls publication and activation.
