// ═══════════════════════════════════════════════════════════
//  Jarvis Trading Server — v1.5 (December 7, 2026)
//
//  v1.5 — V2 WATCH HEADS-UP IS NOW GIANT.
//    The pre-market SP500 V2 heads-up was the weak link: the fill alert had a
//    giant colored banner, but the heads-up (the one you act on, the night
//    before) was a small yellow card. It now matches the fill alert's weight:
//      - ENTRY heads-up: green banner, "BUY AT TOMORROW'S OPEN" in giant caps
//      - EXIT  heads-up: orange banner, "SELL / EXIT AT TOMORROW'S OPEN"
//      - the instruction (rest a Market-On-Open order) is up top, not the footer
//    Routing is unchanged: V2 -> V2 chat, own sound, 60s repeat, follower copies.
//    V1 heads-ups stay muted, and the TradingView watch alerts for V1 should
//    simply not be created (see SP500 Watch v5).
//    New command: "testv2watch" / "/testv2watch" fires a labeled SAMPLE entry
//    heads-up and exit heads-up through the real formatter. Sheet untouched.
//
//  Jarvis Trading Server — v1.4 (December 4, 2026)
//
//  v1.4 — ALERT TIERS: SP500 V2 LOUD, SP500 V1 MUTED.
//
//    SP500 V2 is the system that gets traded, so its alerts must never be
//    missed. SP500 V1 is the paper control — still delivered, just quiet.
//
//    V2 (loud):  full-width banner lines, the signal in giant bold caps with a
//                row of colored squares, price/stop/risk up top, and a normal
//                push notification (sound + vibration). No [PAPER] tag — it is
//                the traded system — and the footer asks for the fill reply.
//    V1 (muted): compact italic card, no banner, and sent with Telegram's
//                disable_notification flag — it lands in the chat and bumps the
//                unread badge, but makes no sound and no vibration.
//    Everything else (cattle, corn, beans, CarryTrend, V10): unchanged.
//
//    v1.4b — OWN SOUND + REPEAT FOR V2.
//      TELEGRAM_CHAT_ID_V2 (env, optional): a second chat/group the bot is in.
//        V2 alerts go there; set a custom notification sound on THAT chat in
//        the Telegram app and V2 sounds different from everything else.
//        "traded" replies and price/test commands answer in whichever chat they
//        were sent from. Unset = V2 stays in the main chat (still loud).
//      V2_REPEAT_MS (env, default 60000, 0 = off): V2 alerts and heads-ups are
//        sent a second time, tagged "🔁 REPEAT". Only the first send is stored
//        for the "traded" reply; the repeat never touches the sheet.
//
//    Mechanics: alertTier(algo) -> 'loud' | 'muted' | 'normal'.
//    sendTelegram() takes an optional 3rd arg { silent: true }. Telegram bots
//    cannot choose a notification SOUND per message, so for a distinct tone set
//    a custom sound on this chat in the Telegram app (Notifications > Sound).
//    Exits (FLAT / STOP) on V2 are loud too — a missed exit is worse than a
//    missed entry. V2 SKIP rows still go to the sheet only, no ping, as before.
//
//  Jarvis Trading Server — v1.3 (September 17, 2026)
//
//  v1.3 — FIX #10 (SOURCE): THE FLIP-WRITE-RACE ITSELF.
//
//    This is the bug the Apps Script side (v4.6/v4.7/v4.8) has been
//    patching the SYMPTOMS of. resolvePosition_() and
//    priorPositionDir_() both had to learn to detect and skip past a
//    flip's new entry landing BEFORE its own exit row, because nothing
//    ever stopped that from happening. v4.8 added LockService on the
//    Apps Script side, which stops two writes from CORRUPTING each
//    other, but a lock only serializes — it says nothing about ORDER.
//    Whichever request happens to acquire the lock first still wins,
//    and this server never controlled that.
//
//    Root cause: TradingView fires a flip as two separate alerts (the
//    exit, then the new entry) seconds or less apart, and V9/V10 fire
//    on the same ticker within seconds of each other on every signal.
//    Each alert arrives as its own POST /webhook request, and each
//    request's logToSheet() call is an independent https round trip to
//    Google. Two in-flight requests race: if the second request's
//    Google call happens to come back faster than the first's (normal
//    network jitter, or the first hitting a slow response), its row
//    lands in the sheet FIRST even though it fired SECOND. Nothing
//    here ever enforced "write in the order alerts arrived."
//
//    FIX: queueSheetWrite() wraps every Sheet1-relevant call to
//    logToSheet() (main alert, SKIP, the `test` command) in a chained
//    promise queue. Each call only starts once every call queued
//    ahead of it has finished, so writes reach Apps Script strictly in
//    the order this server received the requests for them — matching
//    the order TradingView fired them in. Combined with v4.8's lock
//    (which stops concurrent writes from corrupting each other), this
//    closes the gap end to end: v4.8 makes writes safe, v1.3 makes
//    them land in the right order. Telegram sends are NOT queued —
//    there's no ordering requirement there, only for what lands in
//    Sheet1. The Slippage- and Prices-tab writes (handleTelegramReply,
//    handlePriceCommand) are one-at-a-time by nature (a human replying
//    to one alert, or typing one price command) and don't carry the
//    same race, so they're left on the unqueued logToSheet() as before.
//
//    CAVEAT, stated plainly: this queue guarantees writes leave this
//    server in arrival order. It cannot guarantee TradingView's two
//    webhook POSTs arrive at this server in the same order they fired
//    in — that's one network hop upstream of anything this code can
//    control. What it removes is the race this server was ADDING on
//    top of that hop, which is the part that was actually provable
//    (V9/V10 fire seconds apart, every time, and the corruption showed
//    up exactly where that pattern says it should).
// ═══════════════════════════════════════════════════════════
//  Jarvis Trading Server — v1.2 (August 4, 2026)
//
//  v1.2 — FIX #3: THE SLIPPAGE CONFIRMATION NO LONGER LIES EITHER.
//    handleTelegramReply() sent "✅ SLIPPAGE LOGGED" and only THEN
//    attempted the write, never looking at the result. On July 14, 2026
//    all four cattle fills produced that confirmation and none of the
//    four rows landed — GFX2026 341.10, GFF2027 335.00, GFK2027 328.12,
//    GFQ2027 325.00, $5,027.50 of adverse slippage that survived only
//    because it happened to be printed in the Telegram message.
//
//    Now: write first, verify with sheetWriteOk(), then send either the
//    confirmation or a 🚨 SLIPPAGE WRITE FAILED notice. The failure
//    notice carries a pipe-delimited paste line in Slippage-tab column
//    order, so a failed write still leaves you something to hand-enter
//    instead of a number you have to reconstruct a month later.
//
//    Refactor note: the verdict string is now derived from a plain
//    `slipLabel` ('Favorable' / 'Minor Adverse' / 'Significant Adverse')
//    so the same classification can go in the Telegram text and in the
//    paste line. The displayed wording is unchanged.
//
//    ⚠ The paste line uses the CORRECT direction rule (it checks whether
//    you were buying or selling). The Apps Script does not — see fix #5,
//    still open. Until that lands, hand-entered rows will be more
//    accurate than auto-written ones on the Direction column.
//
//  v1.1 — FIX #1 & #2: THE SERVER NO LONGER LIES TO TRADINGVIEW.
//    Symptom that led here: on July 14, 2026, eight FC V9/V10 SCALE
//    alerts fired, Telegram delivered all eight, TradingView logged
//    "Webhook successfully delivered" on all eight, and not one row
//    reached the Google Sheet. The monthly review could not tell
//    whether the alerts had fired at all.
//
//    Cause: /webhook called res.end('OK') as its FIRST action, before
//    parsing the body, before Telegram, and before the sheet write.
//    TradingView's status column therefore only ever meant "the Node
//    process accepted the TCP request." It could never mean "the row
//    landed." logToSheet() already returns Google's reply — 'OK' on a
//    successful append — and nothing looked at it.
//
//    Changes in v1.1:
//      1. /webhook responds in a finally block AFTER the work, with 502
//         when the sheet write fails and 500 when the handler throws.
//      2. sheetWriteOk() inspects Google's reply. 'OK' and
//         'slippage logged' pass. Everything else fails — including the
//         silent 'NO_URL' when APPS_SCRIPT_URL is unset, and the HTML
//         error page a stale deployment returns.
//      3. warnSheetFailure() pushes a 🚨 Telegram alarm on any failed
//         write, naming the ticker, signal, price and Google's reply.
//      4. formatTelegram(data) was called OUTSIDE the try block. Any
//         throw in it killed the handler with no log and no response.
//      5. logToSheet(): the https request had NO timeout, so a hung
//         Google call would never resolve. Worse, the 301/302 redirect
//         branch had NO 'error' handler at all — an unhandled 'error'
//         event on a ClientRequest throws and can take the process
//         down. Both fixed; both are plausible causes of past restarts.
//      6. sendTelegram(): added a timeout, and it resolves null on
//         failure instead of rejecting.
//
//    Verified Aug 4, 2026: `test` returned ✅ with row 27 landing at
//    6:05:32 PM CT (~1s round trip), and with APPS_SCRIPT_URL cleared
//    it returned 🚨 TEST FAILED / NO_URL at 6:09 PM CT.
//
//    KNOWN TRADEOFF: waiting for Google means a slow-but-successful
//    write can make TradingView log a failure. That is a false alarm
//    replacing a false all-clear, which is the safer direction to be
//    wrong. Measured round trip is ~1s, so this is theoretical.
//
//  This file had no version header before v1.1. Started one in the same
//  style as the Pine scripts so the next time something breaks, the
//  history is readable.
// ═══════════════════════════════════════════════════════════

const http = require('http');
const https = require('https');

// ── Environment variables ─────────────────────
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID   = process.env.TELEGRAM_CHAT_ID;
// v1.4: optional second chat just for SP500 V2, so it can carry its own
// notification sound in the Telegram app. Unset = V2 uses the main chat.
const TELEGRAM_CHAT_ID_V2 = process.env.TELEGRAM_CHAT_ID_V2 || '';
// v1.4: optional read-only follower copies of V2 alerts (comma-separated chat
// IDs, e.g. a family member's private chat with the bot). They get the alert
// once, with the action lines swapped for a "not a recommendation" note.
// Anything typed in a follower chat is ignored by /telegram (no price, test or
// traded commands), so followers can never write to the sheet.
const V2_COPY_CHAT_IDS = (process.env.TELEGRAM_CHAT_ID_V2_COPY || '').split(',').map(x => x.trim()).filter(Boolean);
// v1.4: V2 alerts are sent a second time this many ms later. 0 = off.
const V2_REPEAT_MS = process.env.V2_REPEAT_MS !== undefined ? parseInt(process.env.V2_REPEAT_MS, 10) || 0 : 60000;
const APPS_SCRIPT_URL    = process.env.APPS_SCRIPT_URL;

// ── Timeouts (v1.1) ───────────────────────────
// Nothing outbound was time-bounded before. A hung call used to mean the
// webhook never answered at all.
const SHEET_TIMEOUT_MS    = 10000;
const TELEGRAM_TIMEOUT_MS = 8000;

// ── In-memory signal store ────────────────────
const recentSignals = new Map();
const MAX_STORED = 100;

function storeSignal(messageId, data) {
  recentSignals.set(messageId, {
    ticker:    data.ticker  || '',
    signal:    data.signal  || '',
    price:     data.price   || '',
    algo:      data.algo    || '',
    stopLevel: data.stopLevel || null,
    atr:       data.atr || null,
    suggestedMes: data.suggestedMes || null,
    timestamp: Date.now()
  });
  if (recentSignals.size > MAX_STORED) {
    const firstKey = recentSignals.keys().next().value;
    recentSignals.delete(firstKey);
  }
  console.log('Signal stored — message_id:', messageId, 'ticker:', data.ticker, 'price:', data.price, 'stop:', data.stopLevel, 'atr:', data.atr, 'mes:', data.suggestedMes);
}

// ── Contract multipliers ──────────────────────
// NOTE: order matters. 'ZS' is checked before the generic 'ES' branch, so
// ZS1! (soybeans, $50/pt) can never fall through to the equity multiplier.
function getMultiplier(ticker) {
  if (ticker.includes('GF')) return 500;
  if (ticker.includes('ZC')) return 50;
  if (ticker.includes('ZS')) return 50;
  if (ticker.includes('MES')) return 5;
  if (ticker.includes('ES') || ticker.includes('SP')) return 50;
  return 1;
}

// Shared emoji resolver — one place, used by both the fill-alert formatter
// and the WATCH formatter.
function marketEmoji(ticker) {
  const t = ticker || '';
  if (t.includes('GF')) return '🐄';
  if (t.includes('ZC')) return '🌽';
  if (t.includes('ZS')) return '🫘';
  if (t.includes('ES') || t.includes('SP') || t.includes('MES')) return '📈';
  return '📊';
}

// ── CT timestamp helpers (v1.2) ───────────────
// Used by the slippage failure notice so a manual entry has the same
// date/time format the Slippage tab writes automatically.
function ctDateStr() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); // yyyy-mm-dd
}
function ctTimeStr() {
  return new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour12: false }); // HH:mm:ss
}

// ── Send Telegram message — returns message_id, or null ─
// v1.1: time-bounded, and resolves null on failure rather than rejecting.
// A Telegram outage must not block the webhook response or make a
// successful sheet write look like a crash.
// v1.4: a connection-level failure (no response ever started, not a timeout)
// is retried up to 2 more times. Seen live 12/4/2026: two V2 sends died with an
// empty "Telegram error:" (Node dual-stack connect failure, empty message) while
// the very next send worked. A timeout is NOT retried — the message may have
// been delivered, and a retry would duplicate it.
async function sendTelegram(text, replyToMessageId, opts) {
  const delays = [0, 700, 2000];
  for (let n = 0; n < delays.length; n++) {
    if (delays[n]) await new Promise(r => setTimeout(r, delays[n]));
    const r = await sendTelegramAttempt(text, replyToMessageId, opts);
    if (r.id || !r.retryable) return r.id;
    console.warn('Telegram connection failure — retry ' + (n + 1) + ' of ' + (delays.length - 1));
  }
  return null;
}

function sendTelegramAttempt(text, replyToMessageId, opts) {
  return new Promise((resolve) => {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      console.log('Telegram not configured — skipping');
      resolve({ id: null, retryable: false });
      return;
    }

    let settled = false;
    let gotResponse = false, timedOut = false;
    const done = (val, retryable) => { if (!settled) { settled = true; resolve({ id: val, retryable: !!retryable }); } };

    const payload = { chat_id: (opts && opts.chatId) || TELEGRAM_CHAT_ID, text: text, parse_mode: 'HTML' };
    if (replyToMessageId) payload.reply_to_message_id = replyToMessageId;
    if (opts && opts.silent) payload.disable_notification = true;   // v1.4: muted tier
    const payloadStr = JSON.stringify(payload);

    const options = {
      hostname: 'api.telegram.org',
      path:     '/bot' + TELEGRAM_BOT_TOKEN + '/sendMessage',
      method:   'POST',
      family:   4,   // v1.4: IPv4 only — avoids dual-stack connect failures
      headers:  { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payloadStr) }
    };

    const req = https.request(options, (res) => {
      gotResponse = true;
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          const messageId = parsed.result && parsed.result.message_id;
          if (!messageId) console.error('Telegram returned no message_id:', data.slice(0, 200));
          console.log('Telegram sent, message_id:', messageId);
          done(messageId || null);
        } catch (e) {
          console.error('Telegram response (parse error):', data.slice(0, 200));
          done(null);
        }
      });
    });

    req.setTimeout(TELEGRAM_TIMEOUT_MS, () => {
      timedOut = true;
      req.destroy(new Error('Telegram did not respond in ' + TELEGRAM_TIMEOUT_MS + 'ms'));
    });
    req.on('error', (err) => {
      // v1.4: log code + nested causes; AggregateError has an empty .message.
      const nested = (err && err.errors) ? ' [' + err.errors.map(e => e.code || e.message).join(', ') + ']' : '';
      console.error('Telegram error:', (err && err.message) || '(no message)', '| code:', (err && err.code) || '-', nested);
      done(null, !gotResponse && !timedOut);   // retryable only if nothing was ever answered
    });
    req.write(payloadStr);
    req.end();
  });
}

// ── Log to Google Sheet via Apps Script ───────
// Returns Google's raw reply text so callers can verify success.
// v1.1: both the initial request and the redirect follow are now
// time-bounded and both have error handlers. The redirect branch
// previously had neither.
function logToSheet(params) {
  return new Promise((resolve) => {
    if (!APPS_SCRIPT_URL) {
      console.error('Sheet log SKIPPED: APPS_SCRIPT_URL not set');
      resolve('NO_URL');
      return;
    }

    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };

    const url = new URL(APPS_SCRIPT_URL);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

    const options = {
      hostname: url.hostname,
      path:     url.pathname + url.search,
      method:   'GET',
      headers:  { 'User-Agent': 'Jarvis-Trading-Bot/1.0' }
    };

    const req = https.request(options, (res) => {
      // Apps Script web apps answer with a 302 to script.googleusercontent.com
      if (res.statusCode === 301 || res.statusCode === 302) {
        res.resume(); // drain the redirect body

        let redirectUrl;
        try {
          redirectUrl = new URL(res.headers.location);
        } catch (e) {
          console.error('Sheet redirect had a bad Location header:', res.headers.location);
          done('ERROR: bad redirect location');
          return;
        }

        const req2 = https.request({
          hostname: redirectUrl.hostname,
          path:     redirectUrl.pathname + redirectUrl.search,
          method:   'GET',
          headers:  { 'User-Agent': 'Jarvis-Trading-Bot/1.0' }
        }, (r2) => {
          let d = '';
          r2.on('data', c => d += c);
          r2.on('end', () => {
            console.log('Sheet log [' + r2.statusCode + ']:', d.slice(0, 200));
            done(d);
          });
        });

        req2.setTimeout(SHEET_TIMEOUT_MS, () => {
          req2.destroy(new Error('Google redirect did not respond in ' + SHEET_TIMEOUT_MS + 'ms'));
        });
        req2.on('error', (err) => {
          console.error('Sheet redirect error:', err.message);
          done('ERROR: ' + err.message);
        });
        req2.end();
        return;
      }

      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        console.log('Sheet log [' + res.statusCode + ']:', d.slice(0, 200));
        done(d);
      });
    });

    req.setTimeout(SHEET_TIMEOUT_MS, () => {
      req.destroy(new Error('Google did not respond in ' + SHEET_TIMEOUT_MS + 'ms'));
    });
    req.on('error', (err) => {
      console.error('Sheet error:', err.message);
      done('ERROR: ' + err.message);
    });
    req.end();
  });
}

// ── Serialized Sheet1 write queue (v1.3) ──────────────────
// See the FIX #10 header note. Every call to queueSheetWrite() is
// chained onto this promise so it cannot start until every call queued
// ahead of it — in the order they were made — has finished. That turns
// "whichever Google round trip finishes first wins" into "writes land
// in the order the alerts arrived here."
let sheetWriteQueue = Promise.resolve();
function queueSheetWrite(params) {
  const result = sheetWriteQueue.then(() => logToSheet(params));
  // Keep the chain alive even if this write fails — logToSheet already
  // resolves (never rejects) on failure, but guard it anyway so one bad
  // link can never wedge every write queued behind it.
  sheetWriteQueue = result.catch(() => {});
  return result;
}

// ── Did the sheet actually take the row? (v1.1) ────────────
// Apps Script doGet replies with the literal 'OK'. The logSlippage action
// replies 'slippage logged'. A thrown error replies 'Error: ...'. A stale or
// misconfigured deployment returns a Google HTML error page. And logToSheet
// returns 'NO_URL' when the env var is missing. Anything that is not a
// known-good string is a failure.
function sheetWriteOk(reply) {
  const r = (reply || '').toString().trim();
  return /^OK\b/i.test(r) || /^slippage logged$/i.test(r);
}

// ── Alarm on a failed write (v1.1) ────────────────────────
// This is the message that did not exist on July 14, 2026.
async function warnSheetFailure(context, reply) {
  const detail = (reply || '(empty)').toString().slice(0, 200);
  console.error('SHEET WRITE FAILED —', context, '→', detail);
  try {
    await sendTelegram(
      '🚨 <b>SHEET WRITE FAILED</b>\n' +
      '━━━━━━━━━━━━━━━━\n' +
      '📋 ' + context + '\n' +
      '↩️ Google said: <code>' + detail + '</code>\n\n' +
      '<i>The alert fired. The row did NOT land. Log it by hand.</i>'
    );
  } catch (e) {
    console.error('Could not send the failure warning:', e.message);
  }
}

// ── Parse incoming alert message ──────────────
function parseAlert(body) {
  try { return JSON.parse(body); } catch(e) { return { raw: body }; }
}

// ── Extract fields from message string ────────
function parseField(msg, field) {
  const m = (msg || '').match(new RegExp(field + ':([\\d.\\-]+)'));
  return m ? m[1] : null;
}

// ── Alert tier (v1.4) ─────────────────────────
// SP500 V2 = traded system -> loud. SP500 V1 = paper control -> muted.
function alertTier(algo) {
  const a = (algo || '').toString();
  if (/SP500\s*V2/i.test(a)) return 'loud';
  if (/SP500\s*V1/i.test(a)) return 'muted';
  return 'normal';
}

// ── Where/how an alert is sent (v1.4) ─────────
function tgOptsFor(algo) {
  const tier = alertTier(algo);
  if (tier === 'muted') return { silent: true };
  if (tier === 'loud' && TELEGRAM_CHAT_ID_V2) return { chatId: TELEGRAM_CHAT_ID_V2 };
  return {};
}

// Send an alert to its tier's destination. If the V2 chat refuses it (bot
// removed, group migrated to a supergroup, wrong ID), resend to the MAIN chat
// with a warning, so a V2 alert can never silently vanish.
async function sendAlert(text, algo) {
  const opts = tgOptsFor(algo);
  const id = await sendTelegram(text, null, opts);
  if (id || !opts.chatId) return id;
  console.error('V2 chat send failed — falling back to main chat. Check TELEGRAM_CHAT_ID_V2.');
  return sendTelegram('⚠️ <b>V2 CHAT DELIVERY FAILED — sent here instead.</b>\n<i>Check TELEGRAM_CHAT_ID_V2 / that the bot is still in the group.</i>\n\n' + text, null, {});
}

// V2 repeat ping: same text, tagged, sent V2_REPEAT_MS later. Fire-and-forget;
// never stored as a signal (reply to the ORIGINAL), never touches the sheet.
// A server restart inside the window drops the repeat, which is acceptable.
function sendV2Copies(text, algo) {
  if (alertTier(algo) !== 'loud' || V2_COPY_CHAT_IDS.length === 0) return;
  const note = '<i>Follow-along copy of a live system signal — information only, not a recommendation to trade.</i>';
  const body = text.replace(/<b>👉[^\n]*<\/b>/g, note).replace(/\n<i>Heads-up only[^\n]*<\/i>/g, '');
  V2_COPY_CHAT_IDS.forEach(id => { sendTelegram(body, null, { chatId: id }).catch(() => {}); });
}

function scheduleV2Repeat(text, algo) {
  if (alertTier(algo) !== 'loud' || !(V2_REPEAT_MS > 0)) return;
  const tag = '<b>🔁 REPEAT — SAME ALERT AS ' + Math.round(V2_REPEAT_MS / 1000) + 's AGO</b>\n';
  setTimeout(() => {
    sendAlert(tag + text, algo).catch(() => {});
  }, V2_REPEAT_MS);
}

// ── LOUD format: SP500 V2 (v1.4) ──────────────
function formatLoudSP500(data, f) {
  const sig = f.signal;
  const isBuy  = (sig === 'LONG' || sig === 'BUY');
  const isSell = (sig === 'SHORT' || sig === 'SELL');
  const isStop = (sig === 'STOP');
  const isFlat = (sig === 'FLAT');

  const bar   = isBuy ? '🟩🟩🟩🟩🟩🟩🟩🟩' : isSell ? '🟥🟥🟥🟥🟥🟥🟥🟥' : isStop ? '🛑🛑🛑🛑🛑🛑🛑🛑' : '⬜⬜⬜⬜⬜⬜⬜⬜';
  const verb  = isBuy ? '🟢 BUY / LONG' : isSell ? '🔴 SELL / SHORT' : isStop ? '🛑 STOPPED OUT' : isFlat ? '⬜ GO FLAT — EXIT' : sig;
  const lead  = (isStop || isFlat) ? '🚨 EXIT — SP500 V2 🚨' : '🚨🚨 SP500 V2 — TRADE THIS 🚨🚨';

  let t = bar + '\n';
  t += '<b>' + lead + '</b>\n';
  t += bar + '\n\n';
  t += '<b>' + verb + '</b>   <b>' + f.ticker + '</b>\n';
  if (f.conviction) t += '📈 <b>' + f.conviction + '</b>\n';
  if (f.price) t += '💰 Price: <b>' + f.price + '</b>\n';

  if (isBuy) {
    if (f.stopLevel) {
      t += '🛑 Stop: <b>' + f.stopLevel + '</b>\n';
      const diff = parseFloat(f.price) - parseFloat(f.stopLevel);
      if (!isNaN(diff) && diff > 0) t += '💸 Max risk (1 ES): <b>$' + (diff * getMultiplier(f.ticker)).toFixed(0) + '</b>\n';
    }
    if (f.atr) t += '📊 ATR: <b>' + f.atr + '</b>\n';
    if (f.suggestedMes) t += '📐 Suggested size: <b>' + f.suggestedMes + ' MES</b>\n';
  }
  if (f.pos !== null) t += '📦 Position: <b>' + (f.pos > 0 ? '+' : '') + f.pos + ' ct</b>\n';
  t += '⏰ ' + f.time + ' CT\n';
  t += '<i>' + f.algo + '</i>\n\n';
  t += bar + '\n';
  t += '<b>👉 Reply "traded [your fill price]" to log your fill</b>';
  return t;
}

// ── MUTED format: SP500 V1 (v1.4) ─────────────
function formatMutedSP500(data, f) {
  const sig = f.signal;
  let t = '<i>🔇 V1 control · ' + (f.sigEmoji ? f.sigEmoji + ' ' : '') + sig + ' ' + f.ticker;
  if (f.price) t += ' @ ' + f.price;
  t += '</i>\n';
  const bits = [];
  if ((sig === 'LONG' || sig === 'BUY') && f.stopLevel) bits.push('stop ' + f.stopLevel);
  if ((sig === 'LONG' || sig === 'BUY') && f.suggestedMes) bits.push(f.suggestedMes + ' MES');
  if (f.pos !== null) bits.push('pos ' + (f.pos > 0 ? '+' : '') + f.pos);
  bits.push(f.time + ' CT');
  t += '<i>' + bits.join(' · ') + '</i>\n';
  t += '<i>' + f.algo + ' · paper — reply "traded [price]" if logging</i>';
  return t;
}

// ── Format Telegram alert message ────────────
function formatTelegram(data) {
  const time = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const msg      = (data.message || '').toString();
  const ticker   = data.ticker  || '';
  const signal   = (data.signal || '').toUpperCase();
  const price    = data.price   || '';
  const algo     = data.algo    || '';

  // Extract sizing fields from message payload
  const stopLevel = parseField(msg, 'STOP');
  const atr       = parseField(msg, 'ATR');
  const suggestedMes = parseField(msg, 'MES');

  // Store on data object for signal storage
  data.stopLevel = stopLevel;
  data.atr = atr;
  data.suggestedMes = suggestedMes;

  const convMatch  = msg.match(/\u2014\s*(PRIME ENTRY|CONFIRMED|MAX ALIGNMENT)/);
  const conviction = convMatch ? convMatch[1] : '';
  const posMatch = msg.match(/POS:\s*(-?\d+)/);
  const pos = posMatch ? parseInt(posMatch[1]) : null;

  const emoji = marketEmoji(ticker);

  let sigEmoji = '';
  if (signal === 'LONG' || signal === 'BUY') sigEmoji = '🟢';
  else if (signal === 'SHORT' || signal === 'SELL') sigEmoji = '🔴';
  else if (signal === 'FLAT') sigEmoji = '⬜';
  else if (signal === 'STOP') sigEmoji = '🛑';

  // v1.4: tiered SP500 formats. Fields were all parsed above; hand them over.
  const tier = alertTier(algo);
  if (tier === 'loud' || tier === 'muted') {
    const f = { signal, ticker, price, algo, conviction, pos, time, stopLevel, atr, suggestedMes, sigEmoji };
    return tier === 'loud' ? formatLoudSP500(data, f) : formatMutedSP500(data, f);
  }

  const isV10        = algo.includes('V10');
  const isSP500      = algo.includes('SP500');
  const isCarryTrend = algo.includes('CarryTrend');
  const isPaperFirst = isSP500 || isCarryTrend;

  let text = emoji + ' <b>JARVIS ALERT</b>';
  if (isV10)        text += ' <i>[SHADOW]</i>';
  if (isPaperFirst) text += ' <i>[PAPER]</i>';
  text += '\n━━━━━━━━━━━━━━━━\n';
  text += sigEmoji + ' <b>' + signal + '</b>  ' + ticker + '\n';
  if (conviction) text += '📈 ' + conviction + '\n';
  if (price)      text += '💰 Price: <b>' + price + '</b>\n';

  // Show stop, ATR, and suggested MES on entry signals
  if ((signal === 'LONG' || signal === 'BUY')) {
    if (stopLevel) {
      text += '🛑 Stop: <b>' + stopLevel + '</b>\n';
      const multiplier = getMultiplier(ticker);
      const priceDiff = parseFloat(price) - parseFloat(stopLevel);
      if (!isNaN(priceDiff) && priceDiff > 0) {
        const dollarRisk = (priceDiff * multiplier).toFixed(0);
        text += '💸 Max risk (1 ES): <b>$' + dollarRisk + '</b>\n';
      }
    }
    if (atr) text += '📊 ATR: <b>' + atr + '</b>\n';
    if (suggestedMes) text += '📐 Suggested size: <b>' + suggestedMes + ' MES</b>\n';
  }

  if (pos !== null) text += '📦 Position: ' + (pos > 0 ? '+' : '') + pos + ' ct\n';
  text += '⏰ ' + time + ' CT\n';
  if (algo) text += '<i>' + algo + '</i>\n';

  if (isV10) {
    text += '\n<i>🔬 V10 shadow tracking — no action needed</i>';
  } else if (isPaperFirst) {
    text += '\n<i>📋 Paper — just reply "traded [price]". ATR & size auto-logged.</i>';
  } else {
    text += '\n<i>Reply "traded [your fill price]" to log your fill</i>';
  }

  return text;
}

// Format the pre-market Watch heads-up (cross-confirmed notice, nothing traded).
function formatWatch(data) {
  const wtime = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const sig = (data.signal || '').toUpperCase();
  const dir = sig === 'WATCH_LONG' ? '🟢 LONG' : sig === 'WATCH_SHORT' ? '🔴 SHORT' : '👀 WATCH';
  const emoji = marketEmoji(data.ticker);
  const title = (data.algo || 'WATCH') + ' — heads-up';
  const wtier = alertTier(data.algo);
  if (wtier === 'loud') {
    const isEntryW = sig === 'WATCH_LONG';
    const isExitW  = sig === 'WATCH';
    const wbar = isEntryW ? '🟩🟩🟩🟩🟩🟩🟩🟩' : isExitW ? '🟧🟧🟧🟧🟧🟧🟧🟧' : '🟨🟨🟨🟨🟨🟨🟨🟨';
    const big  = isEntryW ? "🟢🟢 BUY AT TOMORROW'S OPEN 🟢🟢"
               : isExitW  ? "🟠🟠 SELL / EXIT AT TOMORROW'S OPEN 🟠🟠"
               : '👀 WATCH';
    let w = wbar + '\n<b>🚨🚨 SP500 V2 — HEADS-UP 🚨🚨</b>\n' + wbar + '\n\n';
    w += '<b>' + big + '</b>\n';
    w += '<b>' + (data.ticker || '') + '</b>\n\n';
    w += '<b>👉 REST A MARKET-ON-OPEN ' + (isExitW ? 'SELL' : isEntryW ? 'BUY' : 'ORDER') + ' NOW — before the open.</b>\n\n';
    if (data.price) w += '💰 Close: <b>' + data.price + '</b>\n';
    if (data.message) w += '📋 ' + data.message + '\n';
    w += '⏰ ' + wtime + ' CT\n\n';
    w += wbar + '\n';
    w += '<i>Heads-up only — nothing traded, nothing logged. Matches the system fill at the next open.</i>';
    return w;
  }
  if (wtier === 'muted') {
    return '<i>🔇 V1 heads-up · ' + dir + ' ' + (data.ticker || '') + (data.price ? ' @ ' + data.price : '') +
           ' · ' + wtime + ' CT\n' + (data.message ? data.message + '\n' : '') + 'Nothing traded, nothing logged.</i>';
  }
  let text = emoji + ' <b>' + title + '</b>\n━━━━━━━━━━━━━━━━\n';
  text += dir + '  ' + (data.ticker || '') + '\n';
  if (data.price) text += '💰 Close: <b>' + data.price + '</b>\n';
  if (data.message) text += '📋 ' + data.message + '\n';
  text += '⏰ ' + wtime + ' CT\n';
  text += '<i>Heads-up only — nothing traded, nothing logged. Rest a Market-On-Open order to match the system fill.</i>';
  return text;
}

// ── Handle Telegram reply for slippage ────────
// v1.2: WRITE FIRST, VERIFY, THEN REPORT. The old order sent
// "✅ SLIPPAGE LOGGED" before attempting the write and never read the
// result — which is how four July 14 cattle fills produced four
// confirmations and zero rows.
async function handleTelegramReply(update) {
  const message = update.message;
  if (!message || !message.reply_to_message) return;
  const text      = (message.text || '').trim();
  const replyToId = message.reply_to_message.message_id;
  const match = text.match(/^traded\s+([\d.]+)/i);
  if (!match) return;
  const fillPrice = parseFloat(match[1]);
  const signal    = recentSignals.get(replyToId);
  if (!signal) {
    await sendTelegram('⚠️ <b>Signal not found</b>\nCould not match reply to a stored signal.\nServer may have restarted since the alert fired.', message.message_id, { chatId: message.chat && message.chat.id });
    return;
  }

  if ((signal.algo || '').includes('V10')) {
    await sendTelegram('⚠️ <b>V10 shadow signal — no slippage logging</b>\nThis was a V10 experimental signal. Only reply "traded" to V9 signals.', message.message_id, { chatId: message.chat && message.chat.id });
    return;
  }

  const signalPrice     = parseFloat(signal.price);
  const slippagePts     = fillPrice - signalPrice;
  const multiplier      = getMultiplier(signal.ticker);
  const slippageDollars = slippagePts * multiplier;
  const sign = slippageDollars >= 0 ? '+' : '';

  const isShort = (signal.signal || '').toUpperCase() === 'SHORT' ||
                  (signal.signal || '').toUpperCase() === 'SELL';

  const sigThreshold = signal.ticker.includes('GF') ? 500 :
                       signal.ticker.includes('ZC') ? 100 :
                       signal.ticker.includes('ZS') ? 100 :
                       (signal.ticker.includes('ES') || signal.ticker.includes('SP')) ? 500 : 100;

  // v1.2: plain label first, so the same classification can be reused in the
  // paste line below. Displayed wording is unchanged from v1.1.
  const slipLabel = isShort
    ? (slippageDollars >= 0 ? 'Favorable'
       : Math.abs(slippageDollars) < sigThreshold ? 'Minor Adverse' : 'Significant Adverse')
    : (slippageDollars <= 0 ? 'Favorable'
       : Math.abs(slippageDollars) < sigThreshold ? 'Minor Adverse' : 'Significant Adverse');

  const verdict = (slipLabel === 'Favorable' ? '✅' : slipLabel === 'Minor Adverse' ? '⚠️' : '🛑') +
                  ' ' + slipLabel.toLowerCase();

  const detailBlock =
    '📋 ' + signal.ticker + ' — ' + signal.signal + '\n' +
    '🎯 Signal: <b>' + signal.price + '</b>\n' +
    '💵 Fill:   <b>' + fillPrice + '</b>\n' +
    '📊 Slip: ' + sign + slippagePts.toFixed(4) + ' pts  (' + sign + '$' + slippageDollars.toFixed(2) + ')\n' +
    verdict + '\n';

  // ── The write. Happens BEFORE anything is claimed. ──
  const sheetResult = await logToSheet({
    action:          'logSlippage',
    ticker:          signal.ticker,
    signal:          signal.signal,
    signalPrice:     signal.price,
    fillPrice:       fillPrice.toString(),
    slippagePts:     slippagePts.toFixed(4),
    slippageDollars: slippageDollars.toFixed(2),
    algo:            signal.algo,
    atr:             signal.atr || '',
    suggestedMes:    signal.suggestedMes || ''
  });

  if (sheetWriteOk(sheetResult)) {
    let confirmMsg =
      '✅ <b>SLIPPAGE LOGGED</b>\n' +
      '━━━━━━━━━━━━━━━━\n' +
      detailBlock;

    // Sizing shadow record confirmation (ES/SP500 only)
    if (signal.atr || signal.suggestedMes) {
      confirmMsg += '━━━━━━━━━━━━━━━━\n';
      if (signal.atr) confirmMsg += '📊 ATR logged: <b>' + signal.atr + '</b>\n';
      if (signal.suggestedMes) confirmMsg += '📐 Vol-scaled size logged: <b>' + signal.suggestedMes + ' MES</b>\n';
    }

    confirmMsg += '<i>' + signal.algo + '</i>';
    await sendTelegram(confirmMsg, message.message_id, { chatId: message.chat && message.chat.id });
    console.log('Slippage logged:', signal.ticker, 'signal=' + signal.price, 'fill=' + fillPrice,
                'slip=$' + slippageDollars.toFixed(2), 'atr=' + signal.atr, 'mes=' + signal.suggestedMes,
                'sheet=' + (sheetResult || '').toString().slice(0, 80));
    return;
  }

  // ── Write failed. Say so, and hand back everything needed to enter it. ──
  // Column order matches the Slippage tab: Date, Time CT, Ticker, Signal,
  // Algo, Signal Price, Fill Price, Slippage (pts), Slippage ($), Direction,
  // Entry ATR, Suggested MES.
  const pasteLine = [
    ctDateStr(), ctTimeStr(), signal.ticker, signal.signal, signal.algo,
    signal.price, fillPrice, slippagePts.toFixed(4), slippageDollars.toFixed(2),
    slipLabel, signal.atr || '', signal.suggestedMes || ''
  ].join(' | ');

  const failMsg =
    '🚨 <b>SLIPPAGE WRITE FAILED</b>\n' +
    '━━━━━━━━━━━━━━━━\n' +
    detailBlock +
    '━━━━━━━━━━━━━━━━\n' +
    '↩️ Google said: <code>' + (sheetResult || '(empty)').toString().slice(0, 160) + '</code>\n\n' +
    '<b>NOT SAVED.</b> Enter this on the Slippage tab by hand:\n' +
    '<code>' + pasteLine + '</code>\n' +
    '<i>' + signal.algo + '</i>';

  await sendTelegram(failMsg, message.message_id, { chatId: message.chat && message.chat.id });
  console.error('SLIPPAGE WRITE FAILED —', signal.ticker, signal.signal,
                'signal=' + signal.price, 'fill=' + fillPrice,
                'slip=$' + slippageDollars.toFixed(2),
                '→', (sheetResult || '').toString().slice(0, 160));
}

// ── Handle manual price commands from Telegram ──
//   "prices"              → returns the current Prices-tab list
//   "price TICKER VALUE"  → writes/updates one price
async function handlePriceCommand(update) {
  const message = update.message;
  if (!message) return false;
  const rawText = (message.text || '').trim();

  if (/^prices$/i.test(rawText)) {
    const list = await logToSheet({ action: 'getPrices' });
    await sendTelegram('💲 <b>Current Prices</b>\n━━━━━━━━━━━━━━━━\n' + (list || '(none)'), message.message_id, { chatId: message.chat && message.chat.id });
    console.log('prices command run →', (list || '').toString().slice(0, 120));
    return true;
  }

  const priceMatch = rawText.match(/^price\s+(\S+)\s+([\d.]+)/i);
  if (priceMatch) {
    const result = await logToSheet({ action: 'updatePrice', ticker: priceMatch[1], price: priceMatch[2] });
    const ok = /^OK/i.test((result || '').toString());
    await sendTelegram((ok ? '✅ ' : '🚨 ') + result, message.message_id, { chatId: message.chat && message.chat.id });
    console.log('price command run —', priceMatch[1], priceMatch[2], '→', (result || '').toString().slice(0, 120));
    return true;
  }

  if (/^price(\s|$)/i.test(rawText)) {
    await sendTelegram('Usage: <code>price TICKER VALUE</code>\nExample: <code>price GFX2026 356.50</code>\nOr text <code>prices</code> to see the full list.', message.message_id, { chatId: message.chat && message.chat.id });
    return true;
  }

  return false;
}

// ── HTTP Server ───────────────────────────────
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200);
    res.end('🌽🫘🐄📈 Jarvis Trading Server v1.5 — Online (verified, queued sheet writes, tiered alerts)');
    return;
  }

  // ═══════════════════════════════════════════════════════
  //  /webhook — v1.1: answers TradingView AFTER the work,
  //  with the real outcome.
  // ═══════════════════════════════════════════════════════
  if (req.method === 'POST' && req.url === '/webhook') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', async () => {
      console.log('Alert received:', body);

      let status   = 200;
      let reply    = 'OK';
      let answered = false;

      try {
        const data     = parseAlert(body);
        const sigUpper = (data.signal || '').toUpperCase();

        // WATCH passthrough — pre-market heads-up. Telegram only, no sheet
        // write by design (nothing was traded, so there is nothing to log
        // and nothing to reply "traded" to).
        if (sigUpper === 'WATCH' || sigUpper === 'WATCH_SHORT' || sigUpper === 'WATCH_LONG') {
          const watchMsg = formatWatch(data);
          await sendAlert(watchMsg, data.algo);
          sendV2Copies(watchMsg, data.algo);
          scheduleV2Repeat(watchMsg, data.algo);
          reply = 'WATCH forwarded — no sheet write by design';
          console.log('WATCH forwarded:', data.ticker, data.signal, data.algo);

        // SKIP — composite filter suppressed an entry (SP500 V2 dead zone).
        // Logged for the dashboard skip counter, no Telegram ping.
        } else if (sigUpper === 'SKIP') {
          const skipReply = await queueSheetWrite({
            ticker:  data.ticker  || '',
            signal:  data.signal  || '',
            price:   data.price   || '',
            algo:    data.algo    || '',
            message: data.message || body
          });
          if (sheetWriteOk(skipReply)) {
            reply = 'SKIP logged';
          } else {
            status = 502;
            reply  = 'SHEET WRITE FAILED: ' + skipReply;
            await warnSheetFailure('SKIP ' + (data.ticker || '') + ' ' + (data.algo || ''), skipReply);
          }
          console.log('SKIP:', data.ticker, data.price, '→', skipReply);

        // Normal fill alert — Telegram + sheet, then verify the sheet.
        } else {
          const telegramMsg = formatTelegram(data);   // v1.1: inside the try

          const [messageId, sheetReply] = await Promise.all([
            sendAlert(telegramMsg, data.algo),
            queueSheetWrite({
              ticker:  data.ticker  || '',
              signal:  data.signal  || '',
              price:   data.price   || '',
              algo:    data.algo    || '',
              message: data.message || body
            })
          ]);

          if (messageId && data.ticker && data.price) storeSignal(messageId, data);
          scheduleV2Repeat(telegramMsg, data.algo);
          sendV2Copies(telegramMsg, data.algo);

          if (sheetWriteOk(sheetReply)) {
            reply = 'OK — logged ' + (data.ticker || '') + ' ' + (data.signal || '');
            console.log('Alert processed. Sheet reply:', (sheetReply || '').toString().slice(0, 120));
          } else {
            status = 502;
            reply  = 'SHEET WRITE FAILED: ' + sheetReply;
            await warnSheetFailure(
              (data.algo || '') + ' ' + (data.signal || '') + ' ' +
              (data.ticker || '') + ' @ ' + (data.price || ''),
              sheetReply
            );
          }
        }

      } catch (err) {
        status = 500;
        reply  = 'ERROR: ' + err.message;
        console.error('Alert processing error:', err.message);
        try {
          await sendTelegram(
            '🚨 <b>ALERT PROCESSING CRASHED</b>\n' +
            '━━━━━━━━━━━━━━━━\n' +
            '<code>' + err.message + '</code>\n' +
            '<i>Raw payload: ' + body.slice(0, 200) + '</i>'
          );
        } catch (e) { /* nothing left to try */ }

      } finally {
        if (!answered) {
          answered = true;
          res.writeHead(status, { 'Content-Type': 'text/plain' });
          res.end(reply);
        }
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/telegram') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', async () => {
      res.writeHead(200);
      res.end('OK');
      try {
        const update = JSON.parse(body);
        const fromChat = update.message && update.message.chat && String(update.message.chat.id);
        if (fromChat && V2_COPY_CHAT_IDS.indexOf(fromChat) > -1) return;   // v1.4: follower chats are read-only
        console.log('Telegram update:', JSON.stringify(update).slice(0, 300));

        // ── TEST command — exercises the full Sheet-write chain on demand ──
        const incomingText = (update.message && update.message.text || '').trim().toLowerCase();
        if (incomingText === 'test') {
          const stamp = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' });
          const sheetResult = await queueSheetWrite({
            ticker:  'TEST',
            signal:  'TEST',
            price:   '0',
            algo:    'SYSTEM TEST',
            message: 'connectivity test ' + stamp
          });
          // v1.1: same verifier the webhook uses, instead of a loose /OK/ match
          // that an HTML error page containing the word "ok" could satisfy.
          const ok = sheetWriteOk(sheetResult);
          const report =
            (ok ? '✅ <b>TEST PASSED</b>' : '🚨 <b>TEST FAILED</b>') + '\n' +
            '━━━━━━━━━━━━━━━━\n' +
            'APPS_SCRIPT_URL: ' + (APPS_SCRIPT_URL ? '✅ SET' : '❌ MISSING') + '\n' +
            'Telegram: ✅ working (you got this)\n' +
            'Sheet write reply: <code>' + (sheetResult || '(empty)').toString().slice(0, 160) + '</code>\n' +
            '⏰ ' + stamp + ' CT\n\n' +
            (ok
              ? '<i>Now open the log tab — a TEST row should be there. If it is not, the row landed somewhere else (see fix #4, getActiveSheet).</i>'
              : '<i>The write did NOT land. Nothing is being logged right now.</i>');
          await sendTelegram(report, update.message.message_id, { chatId: update.message.chat && update.message.chat.id });
          console.log('TEST command run — sheet result:', (sheetResult || '').toString().slice(0, 160), '| ok:', ok);
          return;
        }

        // ── testv2 / testv1 (v1.4) — fire a labeled SAMPLE alert through the real
        // formatter and routing. Never touches the sheet, never stores a signal,
        // never goes to follower copies. Works as "testv2" or "/testv2" (the slash
        // form is the one that reaches the bot from inside a group).
        const cmd = incomingText.replace(/^\//, '').replace(/@\w+$/, '');
        if (cmd === 'testv2watch') {
          const mk = (sigName, msg) => '\uD83E\uDDEA <b>TEST \u2014 NOT A REAL SIGNAL. Nothing logged.</b>\n' +
            formatWatch({ ticker: 'ES1!', signal: sigName, price: '7350.25', algo: 'SP500 V2 WATCH', message: msg });
          const t1 = mk('WATCH_LONG', 'V2 ENTRY confirmed at close 7350.25 - composite filter PASSED - FILLS NEXT OPEN - rest a Market-On-Open BUY.');
          const t2 = mk('WATCH', 'V2 EXIT confirmed at close 7390.10 - FILLS NEXT OPEN - rest a Market-On-Open SELL to close.');
          await sendAlert(t1, 'SP500 V2 WATCH');
          await sendAlert(t2, 'SP500 V2 WATCH');
          await sendTelegram('\uD83E\uDDEA testv2watch sent (entry + exit samples)' + (TELEGRAM_CHAT_ID_V2 ? ' to the V2 chat.' : ' to the main chat (V2 chat not set).'),
            update.message.message_id, { chatId: update.message.chat && update.message.chat.id });
          console.log('testv2watch run');
          return;
        }
        if (cmd === 'testv2' || cmd === 'testv1') {
          const isV2 = cmd === 'testv2';
          const algoName = isV2 ? 'SP500 V2' : 'SP500 V1';
          const sample = formatTelegram({
            ticker: 'ES1!', signal: 'LONG', price: '7350.25', algo: algoName,
            message: 'POS:1 Q:1 STOP:7300.71 ATR:24.30 MES:3 \u2014 CONFIRMED'
          });
          const sampleText = '\uD83E\uDDEA <b>TEST \u2014 NOT A REAL SIGNAL. Nothing logged.</b>\n' + sample;
          await sendAlert(sampleText, algoName);
          if (isV2) scheduleV2Repeat(sampleText, algoName);
          await sendTelegram(
            '\uD83E\uDDEA ' + cmd + ' sent' + (isV2 ? (TELEGRAM_CHAT_ID_V2 ? ' to the V2 chat' : ' (V2 chat not set \u2014 main chat)') +
              (V2_REPEAT_MS > 0 ? '; repeat in ' + Math.round(V2_REPEAT_MS / 1000) + 's' : '') : ' silently to the main chat') + '.',
            update.message.message_id, { chatId: update.message.chat && update.message.chat.id });
          console.log(cmd + ' run');
          return;
        }

        const handledPrice = await handlePriceCommand(update);
        if (handledPrice) return;

        await handleTelegramReply(update);
      } catch(err) {
        console.error('Telegram webhook error:', err.message);
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

// v1.1: last-resort net. An unhandled rejection used to be able to kill the
// process silently, which is one candidate for the restarts seen in July.
process.on('unhandledRejection', (err) => {
  console.error('UNHANDLED REJECTION:', err && err.message ? err.message : err);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('Jarvis Trading Server v1.5 running on port ' + PORT);
  console.log('Telegram configured:', !!TELEGRAM_BOT_TOKEN, '| Chat ID:', TELEGRAM_CHAT_ID, '| V2 chat:', TELEGRAM_CHAT_ID_V2 || '(same)', '| V2 repeat ms:', V2_REPEAT_MS, '| Apps Script URL:', !!APPS_SCRIPT_URL);
});
