# Wrong Number

An open-source voice-first interactive mystery for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/), Track 2: Voice-First NPC.

A stranger named Mara calls from 2046. Callers make consequential choices, interrupt dialogue and return to a character who remembers the past. Four deterministic endings are implemented. Gemini primary and Groq backup add natural dialogue without changing narrative decisions; both require their respective API keys configured on the server.

## Current status

The code and story unit tests exist. **A deployed app, live Twilio number, and end-to-end phone call have not yet been verified.** This is not a Devpost submission yet.

## Setup

Requires Node.js 20+.

```bash
npm install
cp .env.example .env
# Set PUBLIC_BASE_URL, TWILIO_AUTH_TOKEN, CALLER_HASH_SECRET, ADMIN_TOKEN
node --env-file=.env src/server.js
npm test
```

A public HTTPS host or tunnel is required for Twilio. Configure the Twilio number's incoming Voice webhook as POST `https://your-domain/voice`. It will return TwiML connecting Conversation Relay to `wss://your-domain/relay`. Set the account's Auth Token, never a publicly committed key. Conversation Relay requires an upgraded Twilio account. Set `GEMINI_API_KEY` (primary) and `GROQ_API_KEY` (backup) in Render environment variables to enable conversational responses. Default models are `gemini-2.5-flash-lite` and `openai/gpt-oss-120b`, configurable with `GEMINI_MODEL` and `GROQ_MODEL`. Never commit keys to the repository. Without either key, Mara uses the deterministic story dialogue. Gemini receives a 2.2-second deadline and Groq a 1.7-second deadline, then the app uses its canonical scripted response. Story choices remain deterministic.

## Architecture

```text
Phone -> Twilio number -> POST /voice -> Conversation Relay -> WSS /relay
                                                              |-> deterministic story engine
                                                              |-> optional LLM dialogue
                                                              |-> on-disk JSON memory
Dashboard -> GET /api/sessions (Bearer ADMIN_TOKEN)
```

## Tests and health

```bash
npm test
curl http://localhost:3000/health
```

The dashboard at `/` authenticates with `ADMIN_TOKEN`; caller phone numbers are hashed before persistence.

## Before production judging

Deploy a persistent Node service with HTTPS/WSS, configure Twilio and your voice number, test real calls including interruptions and reconnects, move JSON storage to durable managed storage, review signature validation in your Twilio account, add retention rules and a public number to the landing page. Keep the test service running throughout judging. Do not represent local unit tests as real Twilio call verification.

MIT licensed. All story text is original.


## Browser Conversation Lab

Navigate to `/simulator` on the deployed site. The simulator uses the **ADMIN_TOKEN** from the Render environment to authenticate (the value is entered in the browser, never committed to GitHub or kept in browser storage). After connecting, start a new test session and choose **Auto (Gemini → Groq → story)**, **Gemini only**, **Groq only**, or **Story engine only**. Enter simulated caller utterances in the text box, or run a built-in multi-turn scenario. Each turn shows its input, deterministic story response, actual model response, selected provider, intent, stage change and latency. Export the results as JSON for inspection. This is *text testing*, not a substitute for testing Twilio speech-to-text, ElevenLabs delivery or phone interruptions.

The lab uses administrator-authenticated endpoints under `/api/simulator/`, and its sessions are **in-memory and isolated from real callers**. Sessions disappear on redeployment and server restart. Do not publish the admin token, and use a separate real phone call later for voice-specific validation.
