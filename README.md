# Subdomain Watch

A Cloudflare Worker that monitors domains for **new subdomains** and sends a push notification when one appears.

It runs on a schedule (3 times a day by default), pulls passive DNS data from [HackerTarget](https://hackertarget.com/), compares it with what it has already seen, and alerts you through [ntfy](https://ntfy.sh) on your phone or desktop. No server and no machine left running. Everything lives on Cloudflare's free tier.

## Features

- ⏰ **Scheduled checks** with Cloudflare Cron Triggers (every 8 hours by default)
- 🔔 **Push notifications** through ntfy, with only the *new* subdomains listed, one per line
- 🧠 **Remembers what it has seen** using Workers KV, so you never get the same subdomain twice
- 🌐 **Multiple domains** from one comma-separated variable
- ⚠️ **Error alerts** when a check fails (rate limits, API errors)
- 🔒 **Read-only HTTP endpoint**: visiting the worker URL shows stored results but never triggers a check

## How it works

```
Cron (00:00 / 08:00 / 16:00 UTC)
        │
        ▼
HackerTarget hostsearch ──► strip IPs ──► compare with KV
                                              │
                              new subdomains? ─┴─► ntfy push notification
```

On the first run it saves a baseline and sends a single "Watching <domain>" message instead of notifying the whole list.

## Setup

### 1. Clone and install

```bash
git clone https://github.com/northsia/subdomain-watch.git
cd subdomain-watch
npm install
```

### 2. Create the KV namespace

```bash
npx wrangler kv namespace create SUBS
```

Copy the `id` it prints into `wrangler.jsonc`.

### 3. Configure

```jsonc
{
  "triggers": { "crons": ["0 */8 * * *"] },
  "kv_namespaces": [{ "binding": "SUBS", "id": "YOUR_KV_ID" }],
  "vars": {
    "DOMAINS": "example.com,example.org",
    "NTFY_TOPIC": "your-random-topic-name"
  }
}
```

| Variable     | Description                                          |
|--------------|------------------------------------------------------|
| `DOMAINS`    | Comma-separated list of domains to watch             |
| `NTFY_TOPIC` | Your ntfy topic (subscribe to it in the ntfy app)    |

To check once a day instead, set the cron to `"0 8 * * *"`.

### 4. Get notifications

Install the **ntfy** app ([iOS](https://apps.apple.com/app/ntfy/id1625396347) / [Android](https://play.google.com/store/apps/details?id=io.heckel.ntfy)) and subscribe to your `NTFY_TOPIC`.

### 5. Test and deploy

```bash
# run locally and trigger the cron by hand
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=0+*/8+*+*+*"

# deploy
npx wrangler deploy
```

## Notes

- **Not real-time.** New subdomains are detected at the next scheduled check, up to 8 hours later with the default schedule.
- **Only as complete as HackerTarget's data.** The worker reports subdomains that HackerTarget's passive DNS has recorded, not every subdomain that exists.
- **Rate limits.** HackerTarget's free API limits requests per IP, and Workers share Cloudflare's outgoing IPs. If you keep seeing `API count exceeded`, add a HackerTarget API key (`&apikey=...`).
- **ntfy topics are public.** Anyone who knows the topic name can read the messages, so use a long random name or protect the topic with an access token.

## Disclaimer

This tool only queries publicly available passive DNS data. Use it on domains you own or are authorized to assess, such as within the scope of a bug bounty program.

## Author

Made by **Meed .M.** · [northsia](https://github.com/northsia)
