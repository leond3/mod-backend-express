import {getHypixelStats, getMojangUUID} from "../../../utils/minecraftApi.js";

export default async function(req, res) {
    let { name, uuid } = req.query;

    if (!name && !uuid) {
        return res.status(400).json({ error: "Player name or uuid is required" });
    }

    // Step 1: Get Mojang UUID for the player
    if (!uuid) {
        uuid = await getMojangUUID(name);
    }

    // Step 2: Get Hypixel data for the player
    const hypixelData = await getHypixelStats(uuid);

    const bedwarsData = hypixelData.stats.Bedwars;

    // Step 3: Calculate KDR, Win Rate, and PvP Power
    const finalKills = bedwarsData.final_kills_bedwars || 0;
    const finalDeaths = bedwarsData.final_deaths_bedwars || 0;
    const finalKDR = finalDeaths > 0 ? finalKills / finalDeaths : finalKills;

    const wins = bedwarsData.wins_bedwars || 0;
    const losses = bedwarsData.losses_bedwars || 0;
    const winRate = (wins + losses) > 0 ? wins / (wins + losses) : 0;

    const voidDeaths = bedwarsData.void_deaths_bedwars || 0;
    const deaths = bedwarsData.deaths_bedwars || 0;
    const kills = bedwarsData.kills_bedwars || 0;
    const actualPvpDeaths = deaths - Math.sqrt(voidDeaths);
    const pvpPower = actualPvpDeaths > 0 ? Math.round(100 * Math.sqrt(kills / actualPvpDeaths)) : kills;

    // Assemble stats response
    const stats = {
        name: hypixelData.playername,
        uuid: hypixelData.uuid,
        finalKillDeathRatio: finalKDR,
        winRate,
        pvpPower,
    };

    res.json(stats);
}
