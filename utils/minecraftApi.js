import axios from 'axios';
import { LRUCache } from 'lru-cache';
import {HttpError} from "./route.js";

const cache = new LRUCache({
    max: 100,
    ttl: 1000 * 60 * 5, // 5 minute
});

const pendingRequests = new LRUCache({
    max: 100,
    ttl: 1000 * 60, // 1 minute
});

const HYPIXEL_API_KEY = process.env.HYPIXEL_API_KEY;

if (!HYPIXEL_API_KEY) {
    console.error('Missing HYPIXEL_API_KEY in environment variables.');
}

/**
 * Wraps a fetch function to prevent duplicate concurrent calls for the same key.
 * @param {string} key - Cache key.
 * @param {Function} fetchFn - Function that fetches the data.
 */
async function deduplicatedFetch(key, fetchFn) {
    if (cache.has(key)) {
        return cache.get(key);
    }

    if (pendingRequests.has(key)) {
        return pendingRequests.get(key);
    }

    const promise = (async () => {
        try {
            const result = await fetchFn();
            cache.set(key, result);
            return result;
        } finally {
            pendingRequests.delete(key);
        }
    })();

    pendingRequests.set(key, promise);
    return promise;
}

export async function getMojangUUID(username) {
    return deduplicatedFetch(`getMojangUUID-${username}`, async () => {
        const { data } = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${username}`, {
            validateStatus,
        });
        if (!data?.id) {
            throw new HttpError(`Username "${username}" does not exist.`, 404);
        }
        return data.id;
    });
}

export async function getHypixelStats(uuid) {
    return deduplicatedFetch(`getHypixelStats-${uuid}`, async () => {
        const { data } = await axios.get('https://api.hypixel.net/player', {
            params: { uuid },
            headers: { 'API-KEY': HYPIXEL_API_KEY },
            validateStatus,
        });

        if (!data.success) {
            throw new HttpError(`Hypixel API Error: ${data.cause}`, 500);
        }

        return data.player;
    });
}

export async function getAllSkyblockStats(uuid) {
    return deduplicatedFetch(`getAllSkyblockStats-${uuid}`, async () => {
        const { data } = await axios.get('https://api.hypixel.net/v2/skyblock/profiles', {
            params: { uuid },
            headers: { 'API-KEY': HYPIXEL_API_KEY },
            validateStatus,
        });

        if (!data.success) {
            throw new HttpError(`Hypixel API Error: ${data.cause}`, 500);
        }

        return data.profiles;
    });
}

export async function getActiveSkyblockStatsForMember(uuid) {
    return deduplicatedFetch(`getActiveSkyblockStatsForMember-${uuid}`, async () => {
        const { data } = await axios.get('https://api.hypixel.net/v2/skyblock/profiles', {
            params: { uuid },
            headers: { 'API-KEY': HYPIXEL_API_KEY },
            validateStatus,
        });

        if (!data.success || !Array.isArray(data.profiles)) {
            throw new HttpError(`Hypixel API Error or no profiles found.`, 500);
        }

        const profile = data.profiles.find(p => p.selected);
        if (!profile) {
            throw new HttpError(`No active profile found.`, 404);
        }

        return {
            profile: profile.members[uuid],
            gamemode: profile.game_mode,
        };
    });
}

function validateStatus(status) {
    // Resolve only if the status code is less than 500
    // This means 404 will not throw, but 500+ still will
    return status < 500;
}
