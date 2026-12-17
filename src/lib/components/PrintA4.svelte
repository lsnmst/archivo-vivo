<script>
    import { onMount, onDestroy, tick } from "svelte";
    import PdfMap from "./PdfMap.svelte";

    export let collection;
    export let onClose;

    /* ---------- formato "larguillo": strisce 600 × 138 mm, 6 pannelli da 100 mm ---------- */

    const STRIP_W = 600; // mm
    const MIN_H = 145; // mm
    const PER_STRIP = 6;
    const MM = 96 / 25.4; // px per mm

    // nome dell'autore per i crediti del retro
    const AUTHOR = "Armando Maravilla";

    $: items = collection.items || [];

    // sequenza dei pannelli: mappa, introduzione, un pannello per elemento,
    // lista dei punti, retro con i crediti
    $: panels = [
        { type: "map" },
        { type: "intro" },
        ...items.map((item, i) => ({ type: "item", item, i })),
        { type: "list" },
        { type: "back" },
    ];

    $: strips = chunk(panels, PER_STRIP);

    function chunk(arr, size) {
        const out = [];
        for (let i = 0; i < arr.length; i += size)
            out.push(arr.slice(i, i + size));
        return out;
    }

    // "N 19.37525, W 99.18342" come nella bitácora
    function coords(loc) {
        const lat = Number(loc?.lat);
        const lng = Number(loc?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
        return `${lat >= 0 ? "N" : "S"} ${Math.abs(lat).toFixed(5)}, ${lng >= 0 ? "E" : "W"} ${Math.abs(lng).toFixed(5)}`;
    }

    const titleOf = (item) => item.customTitle || item.title;
    const textOf = (item) => item.customDescription || item.description || "";

    let stripH = MIN_H;
    let measuring = false;

    async function fitHeight() {
        measuring = true;
        await tick();

        const strips = document.querySelectorAll("#book .strip");
        const maxPx = Math.max(0, ...Array.from(strips, (s) => s.offsetHeight));

        stripH = Math.max(MIN_H, Math.ceil(maxPx / MM));
        measuring = false;
        await tick();
    }

    /* ---------- export ---------- */

    async function waitImages() {
        const imgs = document.querySelectorAll("#book img");
        await Promise.all(
            Array.from(imgs).map((img) =>
                img.complete
                    ? Promise.resolve()
                    : new Promise((res) => {
                          img.onload = img.onerror = res;
                      }),
            ),
        );
    }

    let exporting = false;

    async function exportPDF() {
        exporting = true;

        try {
            const el = document.querySelector("#book");

            await document.fonts.ready;
            await waitImages();
            await fitHeight();
            await new Promise((r) => setTimeout(r, 1500)); // attesa mappa

            const { default: html2pdf } = await import("html2pdf.js");

            await html2pdf()
                .set({
                    margin: 0,
                    filename: `bitacora-${(collection.title || "coleccion")
                        .toLowerCase()
                        .replace(/\s+/g, "-")}.pdf`,
                    image: { type: "jpeg", quality: 0.95 },
                    html2canvas: { scale: 2, useCORS: true, allowTaint: true },
                    jsPDF: {
                        unit: "mm",
                        format: [STRIP_W, stripH],
                        orientation: "landscape",
                    },
                    pagebreak: { mode: [] }, // ogni striscia è già alta esattamente una pagina
                })
                .from(el)
                .save();
        } finally {
            exporting = false;
        }
    }

    /* ---------- anteprima ---------- */

    function handleKey(e) {
        if (e.key === "Escape") onClose();
    }

    let previewScale = 1;

    function resizePreview() {
        const availableWidth = window.innerWidth * 0.9;
        previewScale = Math.min(1, availableWidth / (STRIP_W * MM));
    }

    $: bookHeightPx = strips.length * stripH * MM;

    onMount(async () => {
        window.addEventListener("keydown", handleKey);
        document.body.style.overflow = "hidden";
        resizePreview();
        window.addEventListener("resize", resizePreview);

        await document.fonts.ready;
        await waitImages();
        await fitHeight();
    });

    onDestroy(() => {
        window.removeEventListener("keydown", handleKey);
        document.body.style.overflow = "";
        window.removeEventListener("resize", resizePreview);
    });
</script>

<div class="overlay" on:click={onClose}>
    <div class="modal" on:click|stopPropagation>
        <button class="close" on:click={onClose}>✕</button>

        <div class="toolbar">
            <button class="export" on:click={exportPDF} disabled={exporting}>
                {exporting ? "Generando…" : "📄 Exportar a PDF"}
            </button>
        </div>

        <div class="preview">
            <!-- il contenitore ha l'altezza già scalata, così lo scroll è giusto -->
            <div
                class="preview-frame"
                style={`width:${STRIP_W * MM * previewScale}px; height:${bookHeightPx * previewScale}px`}
            >
                <div
                    class="preview-scale"
                    style={`transform: scale(${previewScale})`}
                >
                    <div
                        id="book"
                        class="book"
                        class:measuring
                        style={`--strip-h:${stripH}mm`}
                    >
                        {#each strips as strip}
                            <div class="strip">
                                {#each strip as panel}
                                    <!-- MAPPA -->
                                    {#if panel.type === "map"}
                                        <section class="panel panel-map">
                                            <PdfMap {items} />
                                        </section>

                                        <!-- INTRODUZIONE -->
                                    {:else if panel.type === "intro"}
                                        <section class="panel panel-intro">
                                            <div class="lockup">
                                                <span class="l-bitacora">
                                                    Bitácora
                                                </span>
                                                <span class="l-small">
                                                    cartografía de la
                                                    cotidianidad:
                                                </span>
                                                <span class="l-title">
                                                    {collection.title}
                                                </span>
                                            </div>

                                            {#if collection.description}
                                                {#each collection.description.split(/\n+/) as par}
                                                    <p class="intro-text">
                                                        {par}
                                                    </p>
                                                {/each}
                                            {/if}

                                            <p class="intro-text invite">
                                                Es una invitación a hacerla
                                                tuya, a recorrerla y, si algo
                                                resuena, a sumarle tus propias
                                                notas.
                                            </p>
                                        </section>

                                        <!-- ELEMENTO: tre impaginazioni che si alternano -->
                                    {:else if panel.type === "item"}
                                        <section
                                            class={`panel panel-item v${panel.i % 3}`}
                                        >
                                            <header class="item-head">
                                                <h3>
                                                    {titleOf(panel.item)}<sup>
                                                        {panel.i + 1}
                                                    </sup>
                                                </h3>
                                                <span class="coords">
                                                    {coords(
                                                        panel.item.location,
                                                    )}
                                                </span>
                                            </header>

                                            {#if panel.item.media?.type === "image"}
                                                <img
                                                    src={panel.item.media.url}
                                                    alt=""
                                                    crossorigin="anonymous"
                                                    on:load={fitHeight}
                                                />
                                            {/if}

                                            {#if textOf(panel.item)}
                                                <div class="item-text">
                                                    {#each textOf(panel.item).split(/\n+/) as par}
                                                        <p>{par}</p>
                                                    {/each}
                                                </div>
                                            {/if}
                                        </section>

                                        <!-- PUNTI DEL PERCORSO -->
                                    {:else if panel.type === "list"}
                                        <section class="panel panel-list">
                                            <h2>Puntos del recorrido</h2>
                                            <ol>
                                                {#each items as item, i}
                                                    <li class={`a${i % 3}`}>
                                                        <span class="n">
                                                            {i + 1}
                                                        </span>
                                                        {titleOf(item)}
                                                    </li>
                                                {/each}
                                            </ol>
                                        </section>

                                        <!-- RETRO -->
                                    {:else if panel.type === "back"}
                                        <section class="panel panel-back">
                                            <div class="back-band">
                                                <div class="lockup small">
                                                    <span class="l-bitacora">
                                                        Bitácora
                                                    </span>
                                                    <span class="l-small">
                                                        cartografía de la
                                                        cotidianidad
                                                    </span>
                                                    <span class="l-title">
                                                        {collection.title}
                                                    </span>
                                                </div>
                                                <div class="credits">
                                                    <span>
                                                        Concepto, fotografía :
                                                        {AUTHOR}
                                                    </span>
                                                </div>
                                            </div>
                                        </section>
                                    {/if}
                                {/each}
                            </div>
                        {/each}
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>

<style>
    /* ---------- palette della bitácora ---------- */
    .book {
        --red: #ee2329;
        --blue: #4b87c4;
        --blue-dark: #265e81;
        --blue-band: #60a6c5;
        --title: "Roboto Condensed", "Arial Narrow", sans-serif;
        --body: "Inter", "Helvetica Neue", Helvetica, Arial, sans-serif;
        --mono: "Lucida Console", "Source Code Pro", monospace;
    }

    /* ---------- overlay e anteprima ---------- */
    .overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.6);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 99999;
    }

    .modal {
        width: 95%;
        height: 95%;
        background: #eaeaea;
        overflow: hidden;
        border-radius: 12px;
        position: relative;
    }

    .preview {
        width: 100%;
        height: 100%;
        overflow: auto;
        padding: 60px 0 40px;
        box-sizing: border-box;
    }

    .preview-frame {
        margin: 0 auto;
    }

    .preview-scale {
        transform-origin: top left;
        width: 600mm;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
    }

    .close {
        position: fixed;
        top: 20px;
        right: 20px;
        background: var(--text);
        color: #eee4e4;
        border-radius: 20%;
        width: 24px;
        height: 24px;
        border: none;
        cursor: pointer;
        z-index: 100000;
    }

    .toolbar {
        position: fixed;
        top: 20px;
        right: 80px;
        z-index: 100000;
    }

    .export {
        font-family: "Source Code Pro", monospace;
        font-weight: 300;
        background-color: var(--text);
        color: #eee4e4;
        border: none;
        border-radius: 4px;
        padding: 4px 8px;
        cursor: pointer;
    }

    /* ---------- strisce e pannelli ---------- */
    .book {
        width: 600mm;
        background: white;
        text-align: left; /* #app in app.css centra tutto */
    }

    .strip {
        width: 600mm;
        height: var(--strip-h);
        display: grid;
        grid-template-columns: repeat(6, 100mm);
        background: var(--bg);
        overflow: hidden;
    }

    /* evita una pagina bianca finale per arrotondamento */
    .strip:last-child {
        height: calc(var(--strip-h) - 1px);
    }

    .measuring .strip,
    .measuring .strip:last-child {
        height: auto;
        min-height: var(--strip-h);
    }

    .panel {
        position: relative;
        height: 100%;
        padding: 12mm 14mm;
        box-sizing: border-box;
        font-family: var(--body);
        color: var(--blue);
    }

    /* ---------- mappa ---------- */
    .panel-map {
        padding: 8mm 6mm;
    }

    .panel-map :global(.map) {
        height: 100% !important;
        width: 100%;
    }

    .panel-map :global(.markerrr) {
        width: 5mm;
        height: 5mm;
        font-size: 8px;
        border-width: 1px;
        background: var(--red);
        border-color: white;
    }

    /* ---------- titolo composto ---------- */
    .lockup {
        display: grid;
        font-family: var(--title);
        color: var(--red);
        line-height: 1;
        margin-bottom: 7mm;
    }

    .l-bitacora {
        font-size: 7mm;
        font-weight: 700;
        font-family: "alagard", monospace !important;
    }

    .l-small {
        font-size: 3.6mm;
        font-weight: 400;
        padding-left: 12mm;
        margin: 1mm 0 1.5mm;
        font-family: "alagard", monospace !important;
    }

    .l-title {
        font-size: 11mm;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.01em;
        word-break: break-word;
        font-family: "alagard", monospace !important;
    }

    .intro-text {
        font-family: var(--mono);
        font-size: 2.55mm;
        line-height: 1.35;
        margin: 0 0 3mm;
    }

    .intro-text.invite {
        color: var(--red);
    }

    /* ---------- elementi ---------- */
    .panel-item {
        display: flex;
        flex-direction: column;
        gap: 3mm;
    }

    .item-head h3 {
        margin: 0;
        font-family: "alagard", monospace !important;
        font-weight: 700;
        font-size: 6mm;
        line-height: 1.05;
        color: var(--red);
    }

    .item-head sup {
        font-family: var(--body);
        font-size: 2mm;
        font-weight: 400;
        margin-left: 0.6mm;
        vertical-align: 3mm;
    }

    .coords {
        display: block;
        margin-top: 0.8mm;
        font-size: 2mm;
        letter-spacing: 0.02em;
        color: var(--red);
        font-family: var(--mono);
    }

    .panel-item img {
        display: block;
        flex-shrink: 0;
        width: auto;
        height: auto;
        max-width: 100%;
        max-height: 62mm;
    }

    .item-text {
        margin: 0;
        font-size: 2.6mm;
        font-weight: 300;
        line-height: 1.4;
        font-family: var(--mono);
    }

    .item-text p {
        margin: 0 0 1.5mm;
    }

    /* v0: titolo a destra sopra la foto, testo sotto */
    .v0 .item-head {
        text-align: right;
    }
    .v0 img {
        align-self: flex-end;
    }

    /* v1: titolo a sinistra, testo, foto in basso */
    .v1 {
        justify-content: flex-end;
    }
    .v1 .item-head {
        order: 1;
    }
    .v1 .item-text {
        order: 2;
    }
    .v1 img {
        order: 3;
        align-self: flex-start;
    }

    /* v2: foto in alto, titolo e testo allineati a destra sotto */
    .v2 {
        padding-top: 16mm;
    }
    .v2 img {
        order: 1;
        align-self: flex-end;
    }
    .v2 .item-head {
        order: 2;
        text-align: right;
    }
    .v2 .item-text {
        order: 3;
        text-align: right;
    }

    /* ---------- punti del percorso ---------- */
    .panel-list h2 {
        margin: 0 0 5mm;
        text-align: center;
        font-family: "alagard", monospace !important;
        font-weight: 700;
        font-size: 5mm;
        color: var(--blue);
    }

    .panel-list ol {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 1.4mm;
        font-family: var(--mono);
    }

    .panel-list li {
        font-size: 2.6mm;
        line-height: 1.2;
        color: var(--red);
    }

    .panel-list .n {
        margin-right: 1.5mm;
    }

    /* alternanza sinistra / centro / destra come nella bitácora */
    .panel-list .a0 {
        align-self: flex-start;
    }
    .panel-list .a1 {
        align-self: center;
    }
    .panel-list .a2 {
        align-self: flex-end;
    }

    /* ---------- retro ---------- */
    .panel-back {
        display: flex;
        align-items: flex-end;
        padding: 0;
    }

    .back-band {
        width: 100%;
        padding: 6mm 8mm;
        background: var(--blue-band);
        display: flex;
        flex-direction: column;
        gap: 4mm;
    }

    .lockup.small {
        color: var(--blue-dark);
        margin: 0;
    }

    .lockup.small .l-bitacora {
        font-size: 5mm;
        font-weight: 400;
    }

    .lockup.small .l-small {
        font-size: 2.6mm;
    }

    .lockup.small .l-title {
        font-size: 7mm;
    }

    .credits {
        display: grid;
        gap: 1mm;
        font-size: 2.2mm;
        color: var(--blue-dark);
        font-family: var(--mono);
    }

    .credits strong {
        font-family: var(--title);
        font-size: 3.2mm;
    }
</style>
