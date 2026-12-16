<script>
    import { onMount } from "svelte";
    import { createEventDispatcher } from "svelte";
    import { addToCollection } from "../stores/collections.js";
    import { collections } from "../stores/collections.js";
    import { getCategory } from "../utils/categories";
    import { categoryColors } from "../utils/categoryColor";

    export let item;
    export let activeCollectionId;

    const dispatch = createEventDispatcher();

    function handleAdd() {
        dispatch("add", { item });
    }

    function handleOpenCollection(colId) {
        dispatch("openCollection", { colId });
    }

    function formatDate(date) {
        if (!date) return "";

        return new Date(date).toLocaleDateString("es-ES", {
            day: "numeric",
            month: "long",
            year: "numeric",
        });
    }

    $: usedInCollections = $collections.filter((col) =>
        col.items.some((i) => i.id === item.id),
    );

    function getCategoryLabel(key) {
        return categories?.[key]?.label || key;
    }

    let imgLoaded = false;
    let imgSrc;

    $: {
        imgSrc = item.media?.thumb || item.media?.url;
        imgLoaded = false;
    }

    function handleImgError() {
        if (imgSrc !== item.media?.url) imgSrc = item.media.url;
        else imgLoaded = true; // niente foto: almeno togli l'animazione
    }
</script>

<div class="card" on:click={handleAdd}>
    <div class="badges">
        {#each usedInCollections.slice(0, 2) as col}
            <span
                class="badge"
                on:click|stopPropagation={() => handleOpenCollection(col.id)}
            >
                {col.title}
            </span>
        {/each}

        {#if usedInCollections.length > 2}
            <span class="badge more">
                +{usedInCollections.length - 2}
            </span>
        {/if}
    </div>

    <div class="head">
        <span class="type">
            {#if item.mediaType === "image"}
                🖼
            {/if}
            {#if item.mediaType === "video"}
                🎥
            {/if}
            {#if item.mediaType === "audio"}
                🎧
            {/if}
            {#if item.mediaType === "pdf"}
                📄
            {/if}
        </span>
        <button class="addColl" on:click={handleAdd}>+</button>
    </div>

    <div
        class="category"
        style="border: 2px solid {categoryColors[item.category] ||
            '#999'}; border-radius:5px; background-color:{categoryColors[
            item.category
        ] || '#999'}"
    >
        {getCategory(item.category)?.label}
    </div>

    <!-- MEDIA -->
    {#if item.media?.type === "image"}
        <div class="ph" class:loaded={imgLoaded}>
            <img
                src={imgSrc}
                alt={item.title}
                loading="lazy"
                decoding="async"
                draggable="false"
                on:load={() => (imgLoaded = true)}
                on:error={handleImgError}
                on:contextmenu|preventDefault
            />
        </div>
    {:else if item.media?.type === "video"}
        <p>🎥 video</p>
    {:else if item.media?.type === "audio"}
        <p>🎧 audio</p>
    {:else if item.media?.type === "pdf"}
        <p>📄 pdf</p>
    {:else}
        <p>📍 no media</p>
    {/if}

    <!-- TEXT -->
    <div class="content">
        <div class="head">
            <span class="date">
                <i>{formatDate(item.date)}</i>, {item.title}
            </span>
        </div>
        <!-- <h3>{item.title}</h3> -->
    </div>

    <!-- ACTION -->
    <!--     
    <button
        on:click={() => {
            if (!activeCollectionId) {
                alert("Seleziona prima una collezione");
                return;
            }

            addToCollection(activeCollectionId, item);
        }}
    >
        +
    </button>-->
</div>

<style>
    img {
        -webkit-user-drag: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
    }
    h3 {
        font-size: 0.8em;
        line-height: 1.05;
    }
    .card {
        padding: 0.25em;
        display: flex;
        flex-direction: column;
        height: auto;
        -webkit-box-shadow: 2px 2px 5px rgba(86, 93, 190, 0.7);
        box-shadow: 2px 2px 5px rgba(86, 93, 190, 0.7);
        border: 1px solid rgba(86, 93, 190, 0.1);
    }
    .card img {
        width: 100%;
        height: auto;
        display: block;
        cursor: pointer;
        opacity: 0;
        transition: opacity 0.4s ease;
    }
    .card img:hover {
        filter: grayscale(50%);
    }

    .date {
        display: block;
        margin-top: 4px;
        font-size: 0.65rem;
        line-height: 0.75rem;
    }
    .badges {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 2px;
    }
    .badge {
        text-decoration: none;
        padding: 3px 5px 3px 5px;
        border-radius: 3px;
        display: block;
        color: rgb(86, 93, 190);
        font-size: 0.65rem;
        line-height: 1.2;
        letter-spacing: 0.015em;
        -webkit-hyphens: auto;
        -ms-hyphens: auto;
        hyphens: auto;
        border: 1px solid rgb(86, 93, 190);
        cursor: pointer;
    }
    .head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.25em;
    }
    .addColl {
        background-color: rgb(86, 93, 190);
        border: none;
        border-radius: 5px;
        color: #eee4e4;
    }
    .addColl:hover {
        background-color: rgb(203, 68, 62);
        cursor: pointer;
    }

    .category {
        font-size: 0.62rem;
        line-height: 0.8rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        font-family: "alagard", monospace;
        margin-top: 0.35rem;
        margin-bottom: 0.35rem;
        padding: 0.15rem;
    }

    .ph {
        aspect-ratio: 4 / 5;
        background: linear-gradient(
            100deg,
            rgba(86, 93, 190, 0.08) 40%,
            rgba(86, 93, 190, 0.18) 50%,
            rgba(86, 93, 190, 0.08) 60%
        );
        background-size: 200% 100%;
        animation: shimmer 1.4s linear infinite;
    }

    .ph.loaded {
        aspect-ratio: auto;
        background: none;
        animation: none;
    }

    .ph.loaded img {
        opacity: 1;
    }

    @keyframes shimmer {
        to {
            background-position: -200% 0;
        }
    }

    @media (max-width: 768px) {
        .card img {
            aspect-ratio: 4 / 5;
            object-fit: cover;
        }
    }
</style>
