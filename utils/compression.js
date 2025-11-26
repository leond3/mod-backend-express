import {gunzip} from "node:zlib";
import {parse} from "prismarine-nbt";

export async function parseInventory(base64Data, extract = true) {
    // 1. Base64 decode
    const compressedBuffer = Buffer.from(base64Data, 'base64');

    // 2. Gunzip decompress (returns Buffer of raw NBT binary)
    const decompressedBuffer = await new Promise((resolve, reject) => {
        gunzip(compressedBuffer, (err, result) => {
            if (err) reject(err);
            else resolve(result);
        });
    });

    if (!(decompressedBuffer instanceof Buffer)) {
        throw Error("No decompressed inventory buffer");
    }

    // 3. Parse the raw NBT Buffer
    const { parsed } = await parse(decompressedBuffer);

    // parsed is an object { type, name, value }, value is the actual data
    return extract ? extractExtraAttributesFromList(parsed.value.i.value.value) : simplifyNBT(parsed.value.i);
}

function simplifyNBT(data) {
    if (data === null || data === undefined) return data;

    // If data has type and value fields, unwrap the value and recurse
    if (typeof data === 'object' && 'type' in data && 'value' in data) {
        return simplifyNBT(data.value);
    }

    // If it's an array, simplify each element
    if (Array.isArray(data)) {
        return data.map(simplifyNBT);
    }

    // If it's an object, simplify each key
    if (typeof data === 'object') {
        const result = {};
        for (const key in data) {
            result[key] = simplifyNBT(data[key]);
        }
        return result;
    }

    // Primitive value, return as-is
    return data;
}

function extractExtraAttributesFromList(items) {
    if (!Array.isArray(items)) {
        console.error('Expected an array but got:', items);
        return [];
    }
    return items.map(item => {
        if (!item) {
            return null;
        }

        const tag = item.tag;
        if (!tag || tag.type !== 'compound' || !tag.value) {
            return null;
        }

        const extraAttributes = tag.value.ExtraAttributes;
        if (!extraAttributes || extraAttributes.type !== 'compound' || !extraAttributes.value) {
            return null;
        }

        return simplifyNBT(extraAttributes.value);
    }).filter(Boolean);
}
