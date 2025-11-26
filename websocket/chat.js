import { devLog } from "../utils/logging.js";
import * as crypto from "node:crypto";
import * as url from "node:url";

const websockets = new Set();

/**
 * Convert a timestamp (ms) to a UTC string "YYYY-MM-DD HH:mm:ss"
 */
function toUtcString(ms) {
    const d = new Date(ms);

    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");

    const hours = String(d.getUTCHours()).padStart(2, "0");
    const minutes = String(d.getUTCMinutes()).padStart(2, "0");
    const seconds = String(d.getUTCSeconds()).padStart(2, "0");

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Generate a SHA-256 hash based on the current UTC time, rounded
 * into 7-second buckets.
 *
 * The `offset` parameter lets you shift the bucket forward or backward:
 * - `offset = 0` -> current bucket
 * - `offset = -1` -> previous 7-second bucket
 * - `offset = +1` -> next 7-second bucket
 *
 * This is useful when validating client hashes with slight clock drift.
 *
 * @param {number} [offset=0] - The bucket offset to apply. Negative values go backwards in time, positive values go forwards.
 * @returns {string} A SHA-256 hash (hex string) of the bucket's UTC timestamp string.
 *
 * @example
 * // Suppose current time is 2025-08-17 14:32:10 UTC
 * generateTimeHash(0);  // Hash of "2025-08-17 14:32:7"
 * generateTimeHash(-1); // Hash of "2025-08-17 14:32:00"
 * generateTimeHash(1);  // Hash of "2025-08-17 14:32:14"
 */
function generateTimeHash(offset = 0) {
    const bucketSize = 7 * 1000; // 7 seconds
    const now = Date.now();

    // Calculate start of the bucket with offset
    const bucketTime = Math.round(now / bucketSize + offset) * bucketSize;

    const utcString = toUtcString(bucketTime);

    return crypto.createHash("sha256").update(utcString).digest("hex").toLowerCase();
}

/**
 * Validate a client hash with ±1 bucket tolerance
 */
function isValidClientHash(clientHash) {
    if (!clientHash) return false;
    clientHash = clientHash.toString().toLowerCase();
    return (
        clientHash === generateTimeHash(-1) ||
        clientHash === generateTimeHash(0) ||
        clientHash === generateTimeHash(1)
    );
}

/**
 * Extract "hash" from query params
 */
function getHashFromRequest(request) {
    const { query } = url.parse(request.url, true);
    return query?.hash;
}

/**
 * Broadcast message to all active sessions
 * @param messageObj
 */
function broadcastMessage(messageObj) {
    const message = JSON.stringify(messageObj);

    for (const ws of websockets) {
        if (!ws || ws.readyState !== ws.OPEN) {
            websockets.delete(ws);
            continue;
        }

        try {
            ws.send(message);
        } catch (err) {
            websockets.delete(ws);
        }
    }
}

export default function setupChat(wss) {
    // Handle new connections
    wss.on("connection", (ws, request) => {
        const hash = getHashFromRequest(request);
        if (!isValidClientHash(hash)) {
            devLog(`Invalid or missing client hash (${hash}), closing connection.`);
            ws.close();
            return;
        }

        websockets.add(ws);
        devLog(`Session connected: ${hash}`);

        ws.on("message", (raw) => {
            try {
                const json = JSON.parse(raw.toString());
                devLog(json);
                if (json.type === "message") {
                    broadcastMessage({ type: "message", payload: json.payload });
                }
            } catch (err) {
                devLog("Error processing message:", err);
            }
        });

        ws.on("close", () => {
            devLog(`Session disconnected: ${hash}`);
            websockets.delete(ws);
        });
    });

    setInterval(() => {
        broadcastMessage({ type: "ping" });
    }, 6000);
}
