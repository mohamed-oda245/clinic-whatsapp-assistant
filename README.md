# Clinic WhatsApp Assistant

A bilingual (Egyptian Arabic and English) assistant for clinic WhatsApp chats. It answers price, branch and opening-hours questions, books an appointment end to end, and passes medical questions to a human instead of answering them.

**Live demo (simulated chat, fictional clinic):** https://the5vs-demo-bot.vercel.app/demo

> This is a demo. The clinic ("Smile Dental Clinic"), its prices, branches and doctor are made up. The chat page imitates WhatsApp; nothing is sent to a real WhatsApp number. It has not been deployed for a real clinic.

![Asking a price in Arabic](docs/demo-booking.png)
![Asking a price in English](docs/demo-english.png)

## What it does

- Detects Arabic, English and Franco-Arab (Arabic in Latin letters) and follows language switches.
- Answers from a fixed clinic config: services and prices, branches, hours.
- Runs a booking flow: service, branch, day, time, name, phone, confirmation with a reference code. Details can arrive in any order or in one message.
- Never gives medical advice. Pain, bleeding and medication questions get an apology, a handoff to "the team", and an offer to book. Urgent cases get urgent-care guidance.
- Handles complaints (apology plus a manager callback with a ticket number), reschedule, cancel, and "let me talk to a person".
- Falls back to a free-tier LLM (Groq or Gemini) for off-script questions, if you set a key. Without a key it uses polite scripted fallbacks. It never answers "I can't" or "I don't know" (this is tested).
- Includes a Meta WhatsApp Cloud API webhook (`api/whatsapp.js`) that reuses the same engine. This webhook is written but not tested against a live WhatsApp number.

## Stack

Node.js 18+, zero runtime dependencies. Vercel serverless functions (`api/`), a static chat page (`public/`), and a plain `http` server (`server.js`) for local use. Everything runs on free tiers.

## Run it

```bash
git clone https://github.com/mohamed-oda245/clinic-whatsapp-assistant
cd clinic-whatsapp-assistant
node server.js            # open http://localhost:3000/demo
node test/simulate.js -i  # or chat in the terminal
```

Optional LLM fallback: set `GROQ_API_KEY` (free at console.groq.com) or `GEMINI_API_KEY`.

## Tests

```bash
npm test                              # 75 conversation scenarios against the engine
node server.js & node test/matrix.js  # 79 HTTP-level scenarios against the local server
```

The suite covers full bookings in both languages, mid-flow interruptions, typo-heavy and Franco-Arab input, adversarial input, and a check that no reply contains refusal language. In local runs with no LLM key, `hard.js` passes 75/75 and `matrix.js` passes all 79. CI runs both.

## Make it a specific clinic

All clinic content lives in `lib/clinic.js` (name, doctor, services, prices, branches, hours). Copy it, edit it, and the bot becomes that clinic's assistant.

## Known limitations

- Sessions are held in memory per server instance (they reset on a cold start). Swap the `Map` in `api/chat.js` for Redis to persist.
- Bookings are confirmed in the chat only. Nothing is written to a calendar or sent to the clinic yet.
- `lib/objections.js` and the demo page contain a few branches for other business types (academy, real estate) left over from earlier prototypes.
- The phone-number step can lose the booking context after a stray emoji (found while writing the test matrix; not fixed yet).

## License

MIT
