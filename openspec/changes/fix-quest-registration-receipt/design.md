## Context

The API returns the same 201 for new and existing addresses (#4232). A second registration can retire the first activation link. Password setup through the existing reset endpoint also activates pending accounts.

## Goals / Non-Goals

Preserve the quest return path and guest handoff. Do not infer mailbox ownership or persist form credentials. Other sign-in flows keep their navigation.

## Decisions

Show the same next steps after either acknowledgement. Explicit resend requests password setup, described before pressing the button. Never replay a registration POST after an ambiguous failure. Use the existing synchronous form lock with a short cooldown after failure. Keep the analytics category and add a finite reason code.

## Risks / Trade-offs

The API cannot promise a second identical activation email. Explain the link and give a way to correct a mistyped address. Revert the frontend commit to roll back.
