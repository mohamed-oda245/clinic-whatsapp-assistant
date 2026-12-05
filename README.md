# the5vs Clinic Assistant

A bilingual (Egyptian Arabic and English) assistant for clinic WhatsApp chats. It answers price, branch and opening-hours questions, books an appointment end to end, and passes medical questions to a person instead of answering them.

**Live demo (simulated chat, fictional clinic):** https://the5vs-demo-bot.vercel.app/demo

> This is a demo. The clinic is fictional, and its prices, branches and doctor are made up. The chat page imitates WhatsApp; nothing is sent to a real WhatsApp number, and it has not been deployed for a real clinic.
>
> The deployment at that link is older than this repo: it still carries the previous demo clinic name. The code and page here use the neutral "the5vs Clinic Assistant".

![Asking the price of a veneer in Arabic](docs/demo-booking.png)
![Asking the price of whitening in English](docs/demo-english.png)

## What it does

- Detects Arabic, English and Franco-Arab (Arabic written in Latin letters), and follows the user when they switch language mid-conversation.
- Answers from a fixed clinic config: services and prices, branches, hours.
- Runs a booking flow: service, branch, day, time, name, phone, then a confirmation with a reference code. The details can arrive in any order, or all in one message, and the user can change their mind at the confirmation step.
- Never gives medical advice. Pain, bleeding and medication questions get an apology, a handoff to "the team", and an offer to book. Urgent cases get urgent-care guidance.
- Handles complaints (apology plus a manager callback with a ticket number), reschedule, cancel, and "let me talk to a person".
- Falls back to a free-tier LLM (Groq or Gemini) for off-script questions if you set a key. With no key it uses polite scripted replies. It never answers "I can't" or "I don't know"; every reply is checked for that in the tests.
- Ships a Meta WhatsApp Cloud API webhook (`api/whatsapp.js`) that reuses the same engine. It is written and wired up, but it has never been run against a live WhatsApp number.

## What is in the repo

```
api/chat.js          Vercel function: the demo chat page and its JSON endpoint
api/whatsapp.js      Meta WhatsApp Cloud API webhook, same engine, needs a real number
server.js            Plain Node http server with the same routes, for local use
lib/engine.js        The conversation engine: intents, booking state, replies
lib/clinic.js        All clinic content: name, doctor, services, prices, branches, hours
lib/objections.js    Extra reply branches for other business types
lib/llm.js           Optional free-tier LLM fallback (Groq, Gemini, or any OpenAI-compatible endpoint)
lib/page.js          Serves the chat page
lib/meta.js          Per-slug social preview metadata (empty here)
public/index.html    The chat page (WhatsApp-style, no build step)
docs/*.png           Screenshots used above
test/hard.js         Conversation suite, drives the engine directly
test/matrix.js       HTTP suite, drives a running server
test/simulate.js     Conversation printer and interactive terminal chat (no pass/fail)
.github/workflows/ci.yml  Runs both suites on every push
```

Stack: Node.js 18 or newer, zero runtime dependencies, no build step. Everything runs on free tiers.

## Run it

```bash
git clone https://github.com/mohamed-oda245/clinic-whatsapp-assistant
cd clinic-whatsapp-assistant
node server.js            # open http://localhost:3000/demo
node test/simulate.js     # print the scripted conversations in the terminal
node test/simulate.js -i  # chat with the assistant in the terminal
```

`PORT` changes the port, and there is nothing to install.

Optional LLM fallback: set `GROQ_API_KEY` (free tier at console.groq.com) or `GEMINI_API_KEY`. Without a key the assistant answers off-script questions from its own scripted replies, and that is the path the tests cover.

## Tests

```bash
npm test                 # conversation suite: node test/hard.js local
node server.js &         # the HTTP suite needs a server
npm run test:server      # node test/matrix.js, defaults to http://localhost:3000
```

Run on commit `128aaf3` with Node 22.23.5 and no LLM key set:

| Suite | Result | What it covers |
| --- | --- | --- |
| `test/hard.js` | 75 scenarios, 75 passed, 0 failed | Full bookings in both languages, all-in-one-message and reverse-order bookings, mid-flow interruptions, edits at the confirmation step, Franco-Arab and typo-heavy input, reschedule, cancel, complaints, medical handoff, adversarial and empty input |
| `test/matrix.js` | 79 scenarios, 79 passed, 0 failed | The same paths again over HTTP against a running server, with per-message expectations, an Arabic-script check where Arabic is expected, and a retry on 429 |

Both suites check every reply, not just the last one: never empty, never refusal language ("I can't", "I don't know", "مش عارف"), never the error text. `test/hard.js` runs local mode with a deliberately hostile LLM stub that refuses, throws or returns nothing, so a model failure has to fall back to the scripted reply instead of leaking an error.

`test/matrix.js` takes a base URL (`node test/matrix.js http://localhost:3000`). `test/hard.js` takes `local` (default) or `live`; `live` posts to `BASE_URL` instead of calling the engine in-process.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request: a Node 20 runner runs `test/hard.js`, boots `server.js`, waits until it answers, runs `test/matrix.js` against it, and stops the server. A red run means one of the two suites failed.

What CI does not run: the `live` mode of `test/hard.js` (it posts to the deployed app, which CI does not own) and the WhatsApp webhook in `api/whatsapp.js` (it needs Meta credentials and a real number). Neither is needed for the demo.

The counts above come from a run on that commit, not from an estimate. A lane change that moves them means this file needs the new numbers; CI tells you when a suite fails, but it cannot tell you that this file is stale.

## Make it a specific clinic

All clinic content lives in `lib/clinic.js` (name, doctor, services, prices, branches, hours). Copy it, edit it, and the assistant becomes that clinic's. `CLINIC_NAME_AR` and `CLINIC_NAME_EN` override the name without touching the file.

## Known limitations

- Sessions are held in memory per server instance, so a cold start forgets an open conversation. Swap the `Map` in `api/chat.js` for Redis to persist them.
- Bookings are confirmed in the chat only. Nothing is written to a calendar or sent to the clinic.
- **Booking does not check slot availability.** The assistant confirms in the chat and mints a reference; there is no slot inventory and no booking store behind it, so two conversations can book the same day and time and both get a confirmation card. In front of a real calendar the confirmation must be the result of a conditional write, a unique constraint or compare-and-set on the slot row, with the confirmation card built from that write's result, so a lost race returns "that slot just went" instead of a second card.
- `lib/objections.js` and the demo page carry a few branches for other business types (academy, real estate) left over from earlier prototypes.
- The phone-number step can lose the booking context after a stray emoji. It was found while writing the HTTP suite and is not fixed yet.

## License

MIT
