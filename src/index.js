const fetchSubs = async (domain) => {
  const res = await fetch(
    `https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(domain)}`
  );
  const text = (await res.text()).trim();

  if (!res.ok || /^error|API count exceeded/i.test(text)) {
    throw new Error(`HackerTarget (${domain}): ${text}`);
  }

  // "aa.x.com,162.159.140.229" -> "aa.x.com"
  const hosts = text
    .split('\n')
    .map((line) => line.split(',')[0].trim().toLowerCase())
    .filter(Boolean);

  return [...new Set(hosts)].sort();
};

const notify = async (env, { title, body, tags = 'mag', priority = '3' }) => {
  // ntfy messages max out around 4 KB, so trim long lists
  const MAX = 3500;
  const msg = body.length > MAX ? body.slice(0, MAX) + '\n…(truncated)' : body;

  await fetch(`https://ntfy.sh/${env.NTFY_TOPIC}`, {
    method: 'POST',
    body: msg,
    headers: { Title: title, Tags: tags, Priority: priority },
  });
};

const checkDomain = async (env, domain) => {
  const key = `subs:${domain}`;
  const current = await fetchSubs(domain);
  const previous = await env.SUBS.get(key, 'json');

  // First run: save a baseline, don't spam the whole list
  if (!previous) {
    await env.SUBS.put(key, JSON.stringify(current));
    await notify(env, {
      title: `Watching ${domain}`,
      body: `Baseline saved: ${current.length} subdomains. You'll be notified about new ones.`,
      tags: 'eyes',
    });
    return { domain, total: current.length, new: [] };
  }

  const known = new Set(previous);
  const fresh = current.filter((h) => !known.has(h));

  if (fresh.length) {
    // Merge so subdomains that temporarily drop out of results don't re-alert later
    const merged = [...new Set([...previous, ...current])].sort();
    await env.SUBS.put(key, JSON.stringify(merged));

    await notify(env, {
      title: `${fresh.length} new subdomain${fresh.length > 1 ? 's' : ''} on ${domain}`,
      body: fresh.join('\n'),
      tags: 'rotating_light',
      priority: '4',
    });
  }

  return { domain, total: current.length, new: fresh };
};

const runAll = async (env) => {
  const domains = env.DOMAINS.split(',').map((d) => d.trim()).filter(Boolean);
  const results = [];

  for (const domain of domains) {
    try {
      results.push(await checkDomain(env, domain));
    } catch (err) {
      console.error(err.message);
      await notify(env, { title: `Check failed: ${domain}`, body: err.message, tags: 'warning' });
      results.push({ domain, error: err.message });
    }
  }
  return results;
};

export default {
  // Runs on the cron schedule
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runAll(env));
  },

  // Visiting the worker URL just shows what's stored (doesn't trigger a check)
  async fetch(request, env) {
    const domains = env.DOMAINS.split(',').map((d) => d.trim()).filter(Boolean);
    const out = {};
    for (const d of domains) out[d] = (await env.SUBS.get(`subs:${d}`, 'json')) ?? [];
    return Response.json(out);
  },
};