import { LRUCache } from "lru-cache";

const cache = new LRUCache({
    max: 1000,
    ttl: 1000 * 60 * 60 * 24, // 1 day
});

const LOBBY_REGEX = /[mM]\d+[a-zA-Z]+/;

/**
 * Single endpoint for waypoints
 */
export default async function (req, res) {
    try {
        const method = req.method.toUpperCase();
        if (method === "GET") {
            const id = req.query.id;
            if (!id) return res.status(404).json({message: "Missing 'id' parameter"});
            if (!LOBBY_REGEX.test(id)) return res.status(404).json({message: "Invalid 'id' parameter"});

            return res.json({ status: 200, waypoints: cache.get(id) ?? [] });
        }

        if (method === "POST") {
            const { id, x, y, z, name } = req.body;
            if (!id || x === undefined || y === undefined || z === undefined || !name) {
                return res.status(404).json({message: "Missing fields"});
            }
            if (!LOBBY_REGEX.test(id)) return res.status(404).json({message: "Invalid 'id' parameter"});

            const data = cache.get(id) ?? [];

            // prevent duplicate names
            if (data.some(wp => wp.name === name)) {
                return res.status(409).json({message: "Waypoint with this name already exists"});
            }

            const waypoint = { x: Number(x), y: Number(y), z: Number(z), name: name };
            data.push(waypoint);

            cache.set(id, data);

            return res.status(201).json({ status: 201, added: waypoint, waypoints: data });
        }

        // fallback
        return res.status(405).json({ error: "Method not allowed" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Internal Server Error" });
    }
}
