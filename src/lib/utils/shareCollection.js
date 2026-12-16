function toB64url(bytes) {
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(str) {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function encodeCollection(col) {
    // solo l'essenziale: foto, coordinate e categoria si recuperano dall'archivio tramite l'id
    const payload = {
        t: col.title || "",
        d: col.description || "",
        i: col.items.map((it) => [it.id, it.customTitle || "", it.customDescription || ""]),
    };

    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));

    return toB64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodeCollection(str) {
    const stream = new Blob([fromB64url(str)])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));

    const data = JSON.parse(await new Response(stream).text());

    if (typeof data?.t !== "string" || !Array.isArray(data?.i)) {
        throw new Error("Enlace no válido");
    }

    return data;
}