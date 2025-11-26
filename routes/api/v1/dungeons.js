import {getActiveSkyblockStatsForMember, getMojangUUID} from "../../../utils/minecraftApi.js";
import {parseInventory} from "../../../utils/compression.js";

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
    const skyblockData = await getActiveSkyblockStatsForMember(uuid);

    const backpacks = [];
    if (skyblockData?.profile?.inventory?.backpack_contents) {
        for (let backpack of Object.values(skyblockData.profile.inventory.backpack_contents)) {
            if (backpack?.data) {
                backpacks.push(await parseInventory(backpack.data));
            }
        }
    }

    let inventory = [];
    if (skyblockData?.profile?.inventory?.inv_contents?.data) {
        inventory = await parseInventory(skyblockData.profile.inventory.inv_contents.data);
    }

    let enderchest = [];
    if (skyblockData?.profile?.inventory?.inv_contents?.data) {
        enderchest = await parseInventory(skyblockData.profile.inventory.ender_chest_contents.data);
    }

    res.json({
        dungeons: skyblockData.profile.dungeons,
        inventory,
        enderchest,
        backpacks,
        gamemode: skyblockData.gamemode ?? "normal",
    });
}
