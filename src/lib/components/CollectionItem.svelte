<script>
    import { tick } from "svelte";
    import {
        updateItem,
        updateCollection,
        removeFromCollection,
        moveItem,
    } from "../stores/collections.js";

    import { getCategory } from "../utils/categories.js";
    import { categoryColors } from "../utils/categoryColor.js";

    export let index;
    export let item;
    export let collectionId;
    export let readonly = false;

    let titleEl;
    let descEl;

    function autoResize(el) {
        if (!el) return;
        el.style.height = "auto";
        el.style.height = el.scrollHeight + "px";
    }

    function updateTitle(e) {
        updateItem(collectionId, item.id, {
            customTitle: e.target.value,
        });
    }

    function updateDescription(e) {
        updateItem(collectionId, item.id, {
            customDescription: e.target.value,
        });
    }

    $: koboTitle = item.title;
    $: koboDescription = item.description;
    $: category = getCategory(item.category);
    $: categoryColor = categoryColors[item.category] || "var(--text)";

    $: if (item) {
        tick().then(() => {
            if (titleEl) autoResize(titleEl);
            if (descEl) autoResize(descEl);
        });
    }
</script>

<div class="item" class:no-image={item.media?.type !== "image"}>
    {#if item.media?.type === "image"}
        <img
            class="thumb"
            src={item.media.url}
            alt=""
            draggable="false"
            on:contextmenu|preventDefault
        />
    {/if}

    <div class="body">
        <div class="header">
            <span class="index">{index + 1}</span>

            {#if category}
                <span class="category-tag" style={`--cat:${categoryColor}`}>
                    {category.label}
                </span>
            {/if}
        </div>

        <input
            bind:this={titleEl}
            class="collitem"
            value={item.customTitle ?? ""}
            placeholder={koboTitle}
            {readonly}
            on:input={(e) => {
                updateTitle(e);
            }}
        />

        <textarea
            bind:this={descEl}
            class="colldescr"
            value={item.customDescription ?? ""}
            placeholder={koboDescription ||
                "Aquí puedes añadir una nota, una descripción o una historia sobre este lugar"}
            {readonly}
            on:input={(e) => {
                updateDescription(e);
                autoResize(e.target);
            }}
        />

        {#if !readonly}
            <div class="controls">
                <button
                    title="Quitar"
                    on:click={() => removeFromCollection(collectionId, item.id)}
                >
                    🗑
                </button>
                <button
                    title="Subir"
                    on:click={() => moveItem(collectionId, index, index - 1)}
                >
                    ↑
                </button>
                <button
                    title="Bajar"
                    on:click={() => moveItem(collectionId, index, index + 1)}
                >
                    ↓
                </button>
            </div>
        {/if}
    </div>
</div>

<style>
    .item {
        display: grid;
        grid-template-columns: minmax(120px, 38%) 1fr;
        gap: 0.6rem;
        align-items: start;
        padding: 0.5rem;
        margin-bottom: 0.6rem;
        box-shadow: 2px 2px 5px rgba(86, 93, 190, 0.7);
        border: 1px solid rgba(86, 93, 190, 0.1);
    }

    .item.no-image {
        grid-template-columns: 1fr;
    }

    /* FOTO */
    .thumb {
        display: block;
        width: 100%;
        aspect-ratio: 4 / 5;
        object-fit: cover;
        border-radius: 4px;
        user-select: none;
        -webkit-user-select: none;
        -webkit-user-drag: none;
        -webkit-touch-callout: none;
    }

    /* TESTO */
    .body {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        min-width: 0; /* evita che i testi lunghi allarghino la colonna */
    }

    .header {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        flex-wrap: wrap;
    }

    .index {
        flex: 0 0 auto;
        width: 22px;
        height: 22px;
        display: grid;
        place-items: center;
        border-radius: 20%;
        background: rgb(203, 68, 62);
        color: #eee4e4;
        font-family: "Source Code Pro", monospace;
        font-size: 12px;
        font-weight: 700;
    }

    .category-tag {
        max-width: 100%;
        padding: 0.3rem 0.5rem;
        border-radius: 5px;
        background: var(--cat);
        color: var(--text);
        font-family: "alagard", monospace;
        font-size: 0.6rem;
        line-height: 1;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* CAMPI */
    .collitem,
    .colldescr {
        width: 100%;
        box-sizing: border-box;
        margin: 0;
        padding: 0.3rem 0.4rem;
        background: transparent;
        color: var(--text);
        border: 1px dashed var(--text);
        border-radius: 6px;
        font-family: "Source Code Pro", monospace;
        font-style: normal;
    }

    .collitem {
        font-size: 0.75rem;
        font-weight: 600;
    }

    .colldescr {
        min-height: 3.5em;
        font-size: 0.7rem;
        line-height: 1.3;
        resize: none;
        overflow: hidden;
    }

    .collitem::placeholder,
    .colldescr::placeholder {
        color: var(--text);
        opacity: 0.55;
    }

    .collitem:focus,
    .colldescr:focus {
        outline: none;
        border-style: solid;
    }

    /* nella demo (sola lettura) niente bordo tratteggiato */
    .collitem[readonly],
    .colldescr[readonly] {
        border-color: transparent;
        padding-left: 0;
    }

    /* BOTTONI */
    .controls {
        display: flex;
        gap: 0.3rem;
    }

    .controls button {
        padding: 0.25rem 0.5rem;
        border: 1px solid var(--text);
        border-radius: 5px;
        background: var(--text);
        color: #eee4e4;
        font-size: 0.75rem;
        line-height: 1;
        cursor: pointer;
    }

    .controls button:hover {
        background: #eee4e4;
        color: var(--text);
    }

    /* MOBILE: tutto in colonna, foto a tutta larghezza */
    @media (max-width: 768px) {
        .item {
            grid-template-columns: 1fr;
        }

        .thumb {
            aspect-ratio: 4 / 3;
        }
    }
</style>
