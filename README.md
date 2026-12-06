# the5vs Clinic Assistant

> **Superseded by [the5vs-clinic-whatsapp-demo](https://github.com/mohamed-oda245/the5vs-clinic-whatsapp-demo), which is the code behind https://the5vs-demo-bot.vercel.app/demo.**
> This repo predates the age and medical routing fixes. Run this code and "my son is 6, can he get braces?" comes back with a price, and a medical question typed in Franco-Arab goes to the model instead of the team. The demo repo fixes both. Kept for history; use the demo repo.

A WhatsApp assistant for a clinic. It answers the price, branch and hours questions a front desk answers all day, books the appointment end to end, and puts medical questions in front of a person. Egyptian Arabic, English and Franco-Arab, in the same conversation.

**Live demo (simulated chat, fictional clinic):** https://the5vs-demo-bot.vercel.app/demo runs the demo repo above, not this code.

> This is a demo. The clinic is fictional, and its prices, branches and doctor are made up. The chat page imitates WhatsApp; nothing is sent to a real WhatsApp number, and it has not been deployed for a real clinic.

## What it does

1. **Answers the price, branch and hours questions** → from one config file, with no invented facts.
2. **Books the appointment** → service, branch, day, time, name, phone, then a confirmation with a reference code.
3. **Never confirms a slot that is not there** → a full slot is refused with the times that are still free, and a cancellation goes to the first patient on that slot's waiting list, as an offer that expires in ten minutes.
4. **Refuses to play doctor** → pain, bleeding and medication questions get an apology, a handoff to the team and an offer to book; urgent cases get urgent-care guidance.
5. **Takes the awkward conversations** → complaints with a ticket number and a manager callback, reschedule, cancel, "let me talk to a person".
6. **Follows the patient's language** → Arabic, English or Franco-Arab, switching mid-conversation, typos included.
7. **Runs on WhatsApp itself** → a Meta Cloud API webhook that reuses the same engine.
8. **Refuses anything that is not from Meta** → the webhook checks the request signature in constant time before it reads the message, and drops what does not match.

The booking details can arrive one per message, in reverse order, or all in one line, and the patient can change their mind at the confirmation step. Every reply is checked in all three suites: never empty, never "I can't" or "I don't know" in either language, never the error placeholder.

![Asking the price of a veneer in Arabic](docs/demo-booking.png)
![Asking the price of whitening in English](docs/demo-english.png)

## What the tests show

- **75 conversations** through `node test/hard.js local`, **79** more over HTTP through `node test/matrix.js` against a running server, **8** webhook signature checks, and **15** slot-inventory checks: all passing on Node 22 with no LLM key set.
- **Two defects those tests caught, both fixed:** a child-suitability question that came back with a price, and a medical question written in Franco-Arab that was not routed to the team. The child question and the medical handoff each have their own scenarios today.
- **Live demo:** https://the5vs-demo-bot.vercel.app/demo
- **It is a simulation.** No real clinic, no real WhatsApp number, no real patient. Bookings live in this process rather than a real calendar, and nothing reaches Meta without your own app credentials.

## What is in the repo

```
api/chat.js          Vercel function: the demo chat page and its JSON endpoint
api/whatsapp.js      Meta WhatsApp Cloud API webhook, same engine, needs a real number
server.js            Plain Node http server with the same routes, for local use
lib/engine.js        The conversation engine: intents, booking state, replies
lib/slots.js         Slot inventory: capacity, the hold, the waiting list, time-limited offers
lib/clinic.js        All clinic content: name, doctor, services, prices, branches, hours
lib/objections.js    Extra reply branches for other business types
lib/llm.js           Optional free-tier LLM fallback (Groq, Gemini, OpenAI-compatible)
lib/page.js          Serves the chat page
lib/meta.js          Per-slug social preview metadata (empty here)
public/index.html    The chat page (WhatsApp-style, no build step)
docs/*.png           Screenshots used above
test/hard.js         Conversation suite, drives the engine directly
test/slots.js        Slot inventory and recovery, store level and through the engine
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

The WhatsApp webhook needs four env vars: `WHATSAPP_VERIFY_TOKEN` (any string, pasted into Meta's webhook settings), `WHATSAPP_APP_SECRET` (the Meta app secret, used to verify the request signature), `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` from the app's WhatsApp > API setup page. Point Meta at `https://<your-domain>/api/whatsapp`. With no `WHATSAPP_APP_SECRET` set, the webhook refuses every POST instead of trusting whoever calls it.

## Tests

```bash
npm test                 # conversation suite, webhook gate and slot inventory: node test/hard.js local && node test/webhook.js && node test/slots.js
node server.js &         # the HTTP suite needs a server
npm run test:server      # node test/matrix.js, defaults to http://localhost:3000
```

Run on commit `6b54fef` with Node 22.23.5 and no LLM key set:

| Suite | Result | What it covers |
| --- | --- | --- |
| `test/hard.js` | 75 scenarios, 75 passed, 0 failed | Full bookings in both languages, all-in-one-message and reverse-order bookings, mid-flow interruptions, edits at the confirmation step, Franco-Arab and typo-heavy input, reschedule, cancel, complaints, medical handoff, adversarial and empty input |
| `test/matrix.js` | 79 scenarios, 79 passed, 0 failed | The same paths again over HTTP against a running server, with per-message expectations, an Arabic-script check where Arabic is expected, and a retry on 429 |
| `test/slots.js` | 15 checks, 15 passed | The conditional write behind a confirmation: capacity per slot, two attempts on the last place leaving exactly one winner, a cancellation freeing the seat, the waiting list, an offer that expires, and the whole path again through the engine |
| `test/webhook.js` | 8 checks, 8 passed | A correctly signed POST is accepted and answered; a tampered body, an extra field smuggled into the parsed object, a missing header, a malformed header and a missing app secret are all refused with nothing parsed and nothing sent; the GET handshake still returns the challenge to the right token and 403 to a wrong one |

Both conversation suites check every reply, not just the last one: never empty, never refusal language ("I can't", "I don't know", "مش عارف"), never the error text. `test/hard.js` runs local mode with a deliberately hostile LLM stub that refuses, throws or returns nothing, so a model failure has to fall back to the scripted reply instead of leaking an error.

`test/matrix.js` takes a base URL (`node test/matrix.js http://localhost:3000`). `test/hard.js` takes `local` (default) or `live`; `live` posts to `BASE_URL` instead of calling the engine in-process.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request: a Node 20 runner runs `test/webhook.js` and `test/hard.js`, boots `server.js`, waits until it answers, runs `test/matrix.js` against it, and stops the server. A red run means one of the three suites failed.

What CI does not run: the `live` mode of `test/hard.js`, which posts to the deployed app. The webhook suite needs no credentials: it signs its own request bodies, stubs the outbound send, and never touches the network.

The counts above come from a run on that commit, not from an estimate. A change that moves them means this file needs the new numbers; CI tells you when a suite fails, but it cannot tell you that this file is stale.

## Make it a specific clinic

All clinic content lives in `lib/clinic.js` (name, doctor, services, prices, branches, hours). Copy it, edit it, and the assistant becomes that clinic's. `CLINIC_NAME_AR` and `CLINIC_NAME_EN` override the name without touching the file.

## Known limitations

- Sessions are held in memory per server instance, so a cold start forgets an open conversation. Swap the `Map` in `api/chat.js` for Redis to persist them.
- Bookings are confirmed in the chat only. Nothing is written to a calendar or sent to the clinic.
- **The slot inventory is in the process, not a database.** `lib/slots.js` keeps the day's places in memory with a capacity of 3 per slot (`CLINIC_SLOT_CAPACITY` changes it), so a cold start forgets them and two server instances do not share them. The behaviour in front of a patient is already the one a real calendar needs: the confirmation is built from a write that can fail, and a lost race returns "that slot just went" with the free times. Behind a real calendar `hold()` has to become a conditional write (a unique index on slot and seat, or `UPDATE ... WHERE seats_taken < capacity` returning the row); the engine needs no other change.
- `lib/objections.js` and the demo page carry a few branches for other business types (academy, real estate) left over from earlier prototypes.
- The phone-number step can lose the booking context after a stray emoji. It was found while writing the HTTP suite and is not fixed yet.

## Try it

Open https://the5vs-demo-bot.vercel.app/demo, ask the price of a veneer in Arabic, then switch to English halfway through a booking. Nothing to install.

## License

MIT
