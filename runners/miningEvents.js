import fs from 'fs';
import path from 'path';
import {fileURLToPath} from "url";
import {devLog} from "../utils/logging.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;
const API_URL = 'https://api.soopy.dev/skyblock/chevents/get';
const DATA_DIR = path.join(__dirname, './data');
const CACHE_FILE = path.join(DATA_DIR, 'event_cache.json');

// Map event names to Discord role IDs
const DWARVEN_MINES_EVENT_ROLES = {
    GOBLIN_RAID: '1432012635100156027',
    RAFFLE: '1432013257811562696',
    MITHRIL_GOURMAND: '1432013335364239492',
    BETTER_TOGETHER: '1432013415618056192',
    GONE_WITH_THE_WIND: '1432013488993079449',
    DOUBLE_POWDER: '1432013561239965736',
};
const CRYSTAL_HOLLOWS_EVENT_ROLES = {
    BETTER_TOGETHER: '1432013671365607456',
    GONE_WITH_THE_WIND: '1432013744522788925',
    DOUBLE_POWDER: '1432013815524098159',
};

/** Ensure cache directory exists */
function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** Load persistent cache */
function loadCache() {
    try {
        ensureDataDir();
        if (!fs.existsSync(CACHE_FILE)) return {};
        const data = fs.readFileSync(CACHE_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (err) {
        console.error("Error loading cache:", err);
        return {};
    }
}

/** Save persistent cache */
function saveCache(cache) {
    try {
        ensureDataDir();
        fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
    } catch (err) {
        console.error("Error saving cache:", err);
    }
}

// Initialize cache
let cache = loadCache(); // Example: { DWARVEN_MINES: { event: "", endsAt: 0 }, CRYSTAL_HOLLOWS: {...} }

/**
 * Fetch and return all running events.
 */
async function fetchEventData() {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`API fetch failed: ${res.status}`);
    const json = await res.json();
    return json?.data || {};
}

/**
 * Find the latest event in each region.
 */
function extractLatestEvents(data) {
    const result = {};

    for (const [region, events] of Object.entries(data.event_datas)) {
        const entries = Object.entries(events);
        if (entries.length === 0) continue;

        const latest = entries.reduce((latestEvent, [eventName, eventData]) => {
            if (!latestEvent || eventData.starts_at_min > latestEvent.data.starts_at_min) {
                return { name: eventName, data: eventData };
            }
            return latestEvent
        }, null);

        result[region] = {
            event: latest.name,
            starts_at_min: latest.data.starts_at_min,
            starts_at_max: latest.data.starts_at_max,
            ends_at_min: latest.data.ends_at_min,
            ends_at_max: latest.data.ends_at_max,
            lobby_count: latest.data.lobby_count,
        };
    }

    return result;
}

/**
 * Compare with cached data to detect new events.
 */
function detectChanges(latestEvents) {
    const changes = [];

    for (const [region, eventData] of Object.entries(latestEvents)) {
        if (!region || !eventData) {
            continue;
        }

        const cached = cache[region];
        if (cached?.event === eventData.event || (cached && eventData.ends_at_min <= cached.ends_at_min) || eventData.starts_at_min > Date.now()) {
            continue;
        }

        cache[region] = eventData;
        changes.push({ region, event: eventData.event });
    }

    if (changes.length > 0) saveCache(cache);
    return changes;
}

/**
 * Post event announcement to Discord.
 */
async function postToWebhook(region, eventName) {
    try {
        const roleMap = region === 'DWARVEN_MINES'
            ? DWARVEN_MINES_EVENT_ROLES
            : CRYSTAL_HOLLOWS_EVENT_ROLES;

        const roleId = roleMap[eventName];
        const content = roleId
            ? `<@&${roleId}> ${region.replaceAll('_', ' ')} event: **${eventName.replaceAll('_', ' ')}** has started!`
            : `${region.replaceAll('_', ' ')} event started: **${eventName.replaceAll('_', ' ')}**`;

        const res = await fetch(DISCORD_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content }),
        });

        if (res.ok) {
            devLog(`Posted ${region}:${eventName} to Discord.`);
        } else {
            console.error(`Webhook failed (${region}:${eventName}):`, res.status, await res.text());
        }
    } catch (err) {
        console.error("Error posting to webhook:", err);
    }
}

/**
 * Main loop.
 */
async function main() {
    try {
        const eventData = await fetchEventData();
        const latestEvents = extractLatestEvents(eventData);
        const changes = detectChanges(latestEvents);

        if (changes.length === 0) {
            devLog("No new events detected.");
            return;
        }

        for (const { region, event } of changes) {
            await postToWebhook(region, event);
        }
    } catch (err) {
        console.error("Main loop error:", err);
    }
}

export default function setup() {
    if (!DISCORD_WEBHOOK_URL) {
        console.error("DISCORD_WEBHOOK_URL is not defined!");
        return;
    }

    // Run immediately and every 60 seconds
    main().catch(console.error);
    setInterval(main, 60 * 1000);
    devLog("Startup complete");
}
