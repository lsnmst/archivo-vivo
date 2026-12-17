<script>
  import { onMount, tick } from "svelte";
  import { fetchKobo } from "./lib/api/kobo";
  import {
    collections,
    createCollection,
    addToCollection,
    updateCollection,
    updateItem,
    removeFromCollection,
    moveItem,
    deleteCollection,
  } from "./lib/stores/collections.js";
  import { categories } from "./lib/utils/categories.js";
  import { categoryColors } from "./lib/utils/categoryColor";
  import ArchiveCard from "./lib/components/ArchiveCard.svelte";
  import CollectionItem from "./lib/components/CollectionItem.svelte";
  import MapView from "./lib/components/MapView.svelte";
  import MapViewArchive from "./lib/components/MapViewArchive.svelte";
  import { demoCollection } from "./lib/utils/demoCollection";
  import {
    encodeCollection,
    decodeCollection,
  } from "./lib/utils/shareCollection.js";
  import PrintA4 from "./lib/components/PrintA4.svelte";

  let mainEl;
  let archive = [];
  let loading = true;
  let showArchiveMap = false;

  let presentationCompact = false;
  let lastScroll = 0;

  let activeCategory = null;
  // let sortOrder = "newest";

  let newCollectionTitle = "";
  let activeCollectionId = null;
  let showPrint = false;
  let printCollection = null;
  let fileInput;

  let showCollections = false;
  let mobileTab = "list";
  let tabsEl;

  $: allCollections = [
    demoCollection,
    ...(sharedCollection ? [sharedCollection] : []),
    ...$collections,
  ];

  $: userCollections = $collections;

  $: collection = activeCollectionId
    ? allCollections.find((c) => c.id === activeCollectionId)
    : null;

  $: selectableCollections = $collections.filter((col) => {
    if (!selectedItem) return true;

    return !col.items.some((i) => i.id === selectedItem.id);
  });

  $: categoryFilteredArchive = activeCategory
    ? archive.filter((i) => i.category === activeCategory)
    : archive;

  /*   
  $: filteredArchive = [...categoryFilteredArchive].sort((a, b) => {
    const dateA = new Date(a.date);
    const dateB = new Date(b.date);

    return sortOrder === "newest" ? dateB - dateA : dateA - dateB;
  }); */

  $: filteredArchive = categoryFilteredArchive;

  $: if (archive.length) backfillCategories();

  function backfillCategories() {
    const byId = new Map(archive.map((i) => [i.id, i]));

    for (const col of $collections) {
      for (const it of col.items) {
        const cat = byId.get(it.id)?.category;
        if (!it.category && cat) updateItem(col.id, it.id, { category: cat });
      }
    }
  }

  function goBack() {
    activeCollectionId = null;
  }

  async function showMobileMap() {
    mobileTab = "map";
    await tick();
    tabsEl?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  let archiveScroll = 0; 
  let prevCollectionId = null;

  $: if (mainEl) handleViewChange(activeCollectionId);

  async function handleViewChange(id) {
    if (id === prevCollectionId) return;

    if (prevCollectionId === null) archiveScroll = mainEl.scrollTop;

    prevCollectionId = id;
    if (id) mobileTab = "list"; 

    await tick(); 

    mainEl.scrollTo({ top: id ? 0 : archiveScroll });
  }

  $: activeCategoryData = activeCategory ? categories[activeCategory] : null;

  let ready = false;
  let seed;
  let missingCollection = false;

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(array, s) {
    const rand = mulberry32(s);
    const arr = [...array];

    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }

    return arr;
  }

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));

    const cat = p.get("cat");
    activeCategory = cat && categories[cat] ? cat : null;

    currentPage = Math.max(1, Number(p.get("p")) || 1);

    sharedParam = p.get("share");

    const col = p.get("col");
    const exists = [demoCollection, ...$collections].some((c) => c.id === col);

    activeCollectionId = !sharedParam && col && exists ? col : null;

    // link a una collezione personale aperto su un altro browser
    missingCollection = !sharedParam && !!col && !exists;

    seed = Number(p.get("s")) || Math.floor(Math.random() * 1e9);
  }

  function writeHash() {
    const p = new URLSearchParams();
    p.set("s", String(seed));
    if (activeCategory) p.set("cat", activeCategory);
    if (currentPage > 1) p.set("p", String(currentPage));
    if (activeCollectionId === "shared" && sharedParam)
      p.set("share", sharedParam);
    else if (activeCollectionId) p.set("col", activeCollectionId);
    history.replaceState(null, "", "#" + p.toString());
  }

  $: if (ready) writeHash(activeCategory, currentPage, activeCollectionId);

  function selectCategory(key) {
    activeCategory = key;
    currentPage = 1;
  }

  /* ---------- condivisione ---------- */

  let sharedParam = null; // la stringa "share=" letta dall'URL
  let sharedCollection = null; // la collezione ricevuta, in sola lettura
  let shareStatus = "";

  async function shareCollection(col) {
    const base = location.origin + location.pathname;
    let url;

    if (col.isShared) url = location.href;
    else if (col.isDemo) url = `${base}#col=${col.id}`;
    else url = `${base}#share=${await encodeCollection(col)}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: col.title, url }); // menu di condivisione su telefono
        return;
      }
      await navigator.clipboard.writeText(url);
      shareStatus = "¡Enlace copiado!";
    } catch (err) {
      if (err?.name === "AbortError") return; // l'utente ha chiuso il menu
      prompt("Copia este enlace:", url);
    }

    setTimeout(() => (shareStatus = ""), 2500);
  }

  async function openShared(param) {
    try {
      const data = await decodeCollection(param);
      const byId = new Map(archive.map((i) => [i.id, i]));

      const items = data.i
        .map(([id, customTitle, customDescription]) => {
          const base = byId.get(id);
          return base
            ? {
                ...base,
                customTitle: customTitle || null,
                customDescription: customDescription || null,
              }
            : null; // elemento non più presente nell'archivio
        })
        .filter(Boolean);

      sharedCollection = {
        id: "shared",
        title: data.t,
        description: data.d,
        items,
        isDemo: true, // sola lettura, niente "Eliminar"
        isShared: true,
        settings: { color: "#000000", showPath: true, showNumbers: true },
      };

      activeCollectionId = "shared";
    } catch (err) {
      console.error(err);
      sharedParam = null;
      alert("El enlace compartido no es válido.");
    }
  }

  function saveShared() {
    const { id, isDemo, isShared, ...rest } = sharedCollection;
    const newId = crypto.randomUUID();

    collections.update((cols) => [...cols, { ...rest, id: newId }]);

    sharedCollection = null;
    sharedParam = null;
    activeCollectionId = newId;
  }

  function handleCreate() {
    if (!newCollectionTitle) return;

    const id = createCollection(newCollectionTitle);

    activeCollectionId = id;
    newCollectionTitle = "";
  }

  let showPicker = false;
  let selectedItem = null;
  let newTitle = "";

  function autoResize(el) {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }

  $: if (collection) {
    tick().then(() => {
      const els = document.querySelectorAll(".title-input, .description-input");
      els.forEach(autoResize);
    });
  }

  function openPicker(item) {
    selectedItem = item;
    showPicker = true;
    newTitle = "";
  }

  function closePicker() {
    showPicker = false;
    selectedItem = null;
    newTitle = "";
  }

  function handleSelectCollection(colId) {
    addToCollection(colId, selectedItem);
    closePicker();
  }

  function handleCreateAndAdd() {
    if (!newTitle.trim()) return;

    const id = createCollection(newTitle);
    addToCollection(id, selectedItem);

    closePicker();
  }

  function handleDeleteCollection(id) {
    const ok = confirm("Eliminar esta colección?");

    if (!ok) return;

    deleteCollection(id);

    if (activeCollectionId === id) {
      activeCollectionId = null;
    }
  }

  function exportCollection(collection) {
    const data = JSON.stringify(collection, null, 2);

    const blob = new Blob([data], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;

    a.download =
      `${collection.title || "collection"}`.toLowerCase().replace(/\s+/g, "-") +
      ".json";

    a.click();

    URL.revokeObjectURL(url);
  }

  async function handleImport(event) {
    const file = event.target.files[0];

    if (!file) return;

    try {
      const text = await file.text();

      const data = JSON.parse(text);

      // sicurezza minima
      if (!data.title || !Array.isArray(data.items)) {
        throw new Error("Formato non valido");
      }

      collections.update((cols) => [
        ...cols,
        {
          ...data,
          id: crypto.randomUUID(),
        },
      ]);
    } catch (err) {
      alert("Archivo inválido");
      console.error(err);
    }
  }

  $: collectionsContainingItem = selectedItem
    ? $collections.filter((col) =>
        col.items.some((i) => i.id === selectedItem.id),
      )
    : [];

  $: if (!activeCollectionId && showPrint) {
    showPrint = false;
    printCollection = null;
  }

  onMount(async () => {
    readHash();
    ready = true;
    try {
      archive = shuffle(await fetchKobo(), seed);
    } finally {
      loading = false;
    }

    if (sharedParam) await openShared(sharedParam);

    updateColumns();

    window.addEventListener("resize", updateColumns);

    mainEl.addEventListener("scroll", handleScroll);

    return () => {
      window.removeEventListener("resize", updateColumns);
      mainEl.removeEventListener("scroll", handleScroll);
    };
  });

  function buildPages(items, columns, rowsPerPage = 8) {
    const pageSize = columns * rowsPerPage;
    const pages = [];

    for (let i = 0; i < items.length; i += pageSize) {
      pages.push(items.slice(i, i + pageSize));
    }

    return pages;
  }

  $: pages = buildPages(filteredArchive, columns, 6);

  $: totalPages = pages.length;

  $: paginatedArchive = pages[currentPage - 1] || [];

  $: fillers =
    currentPage === totalPages
      ? (columns - (paginatedArchive.length % columns)) % columns
      : 0;

  $: start =
    paginatedArchive.length === 0
      ? 0
      : filteredArchive.indexOf(paginatedArchive[0]) + 1;

  $: end =
    paginatedArchive.length === 0
      ? 0
      : filteredArchive.indexOf(paginatedArchive[paginatedArchive.length - 1]) +
        1;

  $: if (archive.length && currentPage > totalPages) {
    currentPage = 1;
  }

  function handleScroll() {
    if (mainEl.scrollTop > 80) {
      presentationCompact = true;
    } else {
      presentationCompact = false;
    }
  }

  let currentPage = 1;

  let columns = 4;

  const MIN_CARD = 220;
  const GAP = 8;

  function updateColumns() {
    const width = mainEl?.clientWidth || window.innerWidth;

    if (width < 768) {
      columns = 2;
      return;
    }

    columns = Math.max(2, Math.floor((width - 4 + GAP) / (MIN_CARD + GAP)));
  }

  $: visiblePages = getVisiblePages(currentPage, totalPages);

  function getVisiblePages(currentPage, totalPages) {
    const pages = [];

    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    pages.push(1);

    if (currentPage > 4) {
      pages.push("...");
    }

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (currentPage < totalPages - 3) {
      pages.push("...");
    }

    pages.push(totalPages);

    return pages;
  }

  async function goToPage(page) {
    currentPage = page;

    await tick();

    mainEl.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }
</script>

<!-- 
<svelte:body on:contextmenu|preventDefault on:dragstart|preventDefault />
 -->

{#if !activeCollectionId}
  <button class="floating-map-btn" on:click={() => (showArchiveMap = true)}>
    MAPA
  </button>
{/if}
{#if showArchiveMap}
  <div class="map-overlay">
    <button class="close-map" on:click={() => (showArchiveMap = false)}>
      ✕
    </button>

    <MapViewArchive archive={filteredArchive} />
  </div>
{/if}

<div class="layout">
  <!-- MAIN -->
  <section class="main" bind:this={mainEl}>
    {#if !activeCollectionId}
      <!-- ARCHIVE VIEW -->
      <h2
        style="font-size: 1.1rem;border-bottom: 1px dotted var(--text);border-top: 1px dotted var(--text);"
      >
        CARTOGRAFÍA DE LA COTIDIANIDAD
      </h2>
      <p style="font-size: 0.7rem !important;font-style: italic;">
        de Armando Maravilla
      </p>

      {#if missingCollection}
        <div class="notice">
          <p>
            Esta colección está guardada solo en el navegador de quien la creó.
            Para compartirla, hay que abrirla y usar el botón
            <strong>🔗 Compartir</strong>: ese enlace incluye la colección
            completa.
          </p>
          <button on:click={() => (missingCollection = false)}>✕</button>
        </div>
      {/if}

      <!--       
      <div class="presentation" class:compact={presentationCompact}>
        <p
          style="font-size:0.9em; padding: 1rem; line-height: 1.25em; font-weight: 500;"
        >
          Fotografiar lo cotidiano me abrió una ventana para mirar la ciudad de
          otra manera. Aquello que pisamos o vemos a diario esconde una
          historia, un autor y un contexto cultural, político y artístico.
          Aunque la Ciudad de México es un monstruo caótico, al recorrer sus
          colonias emergen detalles que le otorgan identidad y nos permiten leer
          el paso del tiempo. Esta selección es una pequeña muestra de esos
          gestos sencillos pero excepcionales que habitan las calles. Al estar
          ligada a mis recorridos habituales, sé que cada imagen relata también
          un fragmento de mi propia historia y mi forma de ver la vida. Este
          mapa interactivo nace para ayudarte a descubrir rincones invisibles,
          inspirar nuevos proyectos, motivarte a caminar tu barrio o reconectar
          con tus propias memorias. Esto es un "archivo vivo": un proyecto en
          constante movimiento, porque los encuadres de esta urbe son infinitos
          y jamás cabrán en un solo lugar.
        </p>
      </div>
      -->

      <div class="filters">
        <button
          class:active={activeCategory === null}
          style={`
    border-color: var(--text);
    background-color: ${activeCategory === null ? "var(--text)" : "transparent"};
    color: ${activeCategory === null ? "#fff" : "var(--text)"};
  `}
          on:click={() => selectCategory(null)}
        >
          Todo
        </button>

        {#each Object.entries(categories) as [key, cat]}
          <button
            class:active={activeCategory === key}
            style={`
      border-color: ${categoryColors[key]};
      background-color: ${
        activeCategory === key ? categoryColors[key] : "transparent"
      };
    `}
            on:click={() => selectCategory(key)}
          >
            {cat.label}
          </button>
        {/each}
      </div>

      <!-- 
        SORT NEWEST/OLDEST BUTTON
            <div class="sort-controls">
        <button
          class:active={sortOrder === "newest"}
          on:click={() => (sortOrder = "newest")}
        >
          Más recientes
        </button>

        <button
          class:active={sortOrder === "oldest"}
          on:click={() => (sortOrder = "oldest")}
        >
          Más antiguas
        </button>
      </div>
      -->
      <!-- <h2>CIUDAD DE MÉXICO</h2> -->

      {#if loading}
        <p class="range">Cargando el archivo…</p>

        <div
          class="grid"
          style={`grid-template-columns: repeat(${columns}, 1fr)`}
        >
          {#each Array(columns * 2) as _}
            <div class="skeleton-card">
              <div class="sk-line short"></div>
              <div class="sk-img"></div>
              <div class="sk-line"></div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="range">
          {start}–{end} de {filteredArchive.length}
        </p>

        <div
          class="grid"
          style={`grid-template-columns: repeat(${columns}, 1fr)`}
        >
          {#each paginatedArchive as item}
            <ArchiveCard
              {item}
              on:add={(e) => openPicker(e.detail.item)}
              on:openCollection={(e) => (activeCollectionId = e.detail.colId)}
            />
          {/each}

          <!-- caselle che completano l'ultima riga dell'ultima pagina -->
          {#each Array(fillers) as _, i}
            {#if i === 0}
              <button
                class="filler filler-map"
                on:click={() => (showArchiveMap = true)}
              >
                Ver todo<br />en el mapa →
              </button>
            {:else}
              <div class="filler" aria-hidden="true"></div>
            {/if}
          {/each}
        </div>
      {/if}

      {#if showPicker}
        <div class="overlay" on:click={closePicker}>
          <div class="modal" on:click|stopPropagation>
            {#if selectableCollections.length > 0}
              <h3>Añadir a la colección</h3>

              <!-- LISTA -->
              <div class="list">
                {#each selectableCollections as col}
                  <button
                    class="collection-btn"
                    on:click={() => handleSelectCollection(col.id)}
                  >
                    <span>{col.title}</span>
                    <small>{col.items.length}</small>
                  </button>
                {/each}
              </div>

              <!-- DIVIDER -->
              <div class="divider">o crea una nueva colección</div>
            {:else}
              <h3>Crea una nueva colección</h3>
            {/if}

            <!-- CREATE -->
            <div class="create">
              <input
                bind:value={newTitle}
                placeholder="Nueva colección"
                on:keydown={(e) => e.key === "Enter" && handleCreateAndAdd()}
              />

              <button class="create-btn" on:click={handleCreateAndAdd}>
                + Crear y añadir
              </button>
            </div>
          </div>
        </div>
      {/if}
      <div class="pages">
        <button
          disabled={currentPage === 1}
          on:click={() => goToPage(currentPage - 1)}
        >
          ← Anterior
        </button>

        {#each visiblePages as page}
          {#if page === "..."}
            <span class="ellipsis">…</span>
          {:else}
            <button
              class:active={currentPage === page}
              on:click={() => goToPage(page)}
            >
              {page}
            </button>
          {/if}
        {/each}

        <button
          disabled={currentPage === totalPages}
          on:click={() => goToPage(currentPage + 1)}
        >
          Siguiente →
        </button>
      </div>
    {:else if collection}
      <!-- COLLECTION VIEW -->
      <div class="collection-header">
        <div
          class=""
          style="display: flex;flex-direction: column;padding: 0.1rem;"
        >
          <button class="volver" on:click={goBack}>← Volver al archivo</button>
          <button
            class="print-btn"
            on:click={() => {
              printCollection = collection;
              showPrint = true;
            }}
          >
            📄 Imprimir
          </button>
          <button
            class="print-btn"
            on:click={() => shareCollection(collection)}
          >
            🔗 Compartir
          </button>
          {#if collection.isShared}
            <button class="print-btn" on:click={saveShared}>
              ＋ Guardar en mis colecciones
            </button>
          {/if}
          {#if shareStatus}
            <span class="share-status">{shareStatus}</span>
          {/if}
          {#if !collection.isDemo}
            <button
              class="delete-btn"
              on:click={() => handleDeleteCollection(collection.id)}
            >
              🗑 Eliminar
            </button>
          {/if}
          <button
            class="export-btn"
            on:click={() => exportCollection(collection)}
          >
            ↓ Exportar
          </button>
        </div>

        <div class="collection-meta">
          <textarea
            class="title-input"
            bind:value={collection.title}
            rows="1"
            on:input={(e) => {
              autoResize(e.target);
              updateCollection(activeCollectionId, {
                title: e.target.value,
              });
            }}
            on:focus={(e) => autoResize(e.target)}
            placeholder="Título de la colección"
          />

          <textarea
            class="description-input"
            bind:value={collection.description}
            rows="1"
            on:input={(e) => {
              autoResize(e.target);
              updateCollection(activeCollectionId, {
                description: e.target.value,
              });
            }}
            on:focus={(e) => autoResize(e.target)}
            placeholder="Descripción de la colección"
          />
        </div>
      </div>

      <div class="mobile-tabs" bind:this={tabsEl}>
        <button
          class:active={mobileTab === "list"}
          on:click={() => (mobileTab = "list")}
        >
          Ítems de la colección
        </button>

        <button class:active={mobileTab === "map"} on:click={showMobileMap}>
          Mapa
        </button>
      </div>

      <div class="collection-layout">
        <!-- ITEMS -->
        <div class="collection-items" class:hidden-mobile={mobileTab === "map"}>
          {#each collection.items as item, i}
            <CollectionItem
              {item}
              index={i}
              collectionId={activeCollectionId}
              readonly={collection.isDemo}
            />
          {/each}
        </div>

        <!-- MAP -->
        <div class="collection-map" class:hidden-mobile={mobileTab === "list"}>
          <MapView archive={collection.items} />
        </div>
      </div>
    {:else}
      <!-- SAFETY STATE -->
      <p>Cargando la colección...</p>
    {/if}
    <div class="presentation" style="background-color: #eee4e4 !important;">
      <p
        style="font-size:1em; padding: 1.1rem; line-height: 1.3em; font-weight: 500; color:var(--text); font-family: 'alagard'"
      >
        Cartografía de la Cotidianidad es un proyecto de Armando Maravilla.
        Todas las fotografías son obras originales protegidas por derechos de
        autor. Su reproducción, distribución, descarga o cualquier otro uso sin
        autorización expresa del autor está prohibido.
      </p>
    </div>
  </section>

  <div class:open={showCollections} class="bottom-sheet">
    <button
      class="sheet-handle"
      on:click={() => (showCollections = !showCollections)}
    >
      ABRIR LAS COLECCIONES
    </button>

    <div class="sheet-content">
      {#each allCollections as col}
        <div
          class="collection"
          on:click={() => {
            activeCollectionId = col.id;
            showCollections = false;
          }}
        >
          <strong>{col.title}</strong><br />
          <small>{col.items.length} elementos</small>
        </div>
      {/each}
      <button
        class="import-btn"
        style="color: var(--text);"
        on:click={() => fileInput.click()}
      >
        ↑ Importar colección
      </button>
    </div>
  </div>

  <!-- SIDEBAR -->
  <aside class="sidebar">
    <div class="presentation" class:compact={presentationCompact}>
      <p
        style="font-size:0.9em; padding: 1rem; line-height: 1.25em; font-weight: 500;"
      >
        Fotografiar lo cotidiano me abrió una ventana para mirar la ciudad de
        otra manera. Aquello que pisamos o vemos a diario esconde una historia,
        un autor y un contexto cultural, político y artístico. Aunque la Ciudad
        de México es un monstruo caótico, al recorrer sus colonias emergen
        detalles que le otorgan identidad y nos permiten leer el paso del
        tiempo. Esta selección es una pequeña muestra de esos gestos sencillos
        pero excepcionales que habitan las calles. Al estar ligada a mis
        recorridos habituales, sé que cada imagen relata también un fragmento de
        mi propia historia y mi forma de ver la vida. Este mapa interactivo nace
        para ayudarte a descubrir rincones invisibles, inspirar nuevos
        proyectos, motivarte a caminar tu barrio o reconectar con tus propias
        memorias. Esto es un "archivo vivo": un proyecto en constante
        movimiento, porque los encuadres de esta urbe son infinitos y jamás
        cabrán en un solo lugar.
      </p>
    </div>

    {#if activeCategoryData}
      <div
        class="category-info"
        style={`background-color: ${categoryColors[activeCategory]}`}
      >
        <h3>{activeCategoryData.label}</h3>
        <p>{activeCategoryData.description}</p>
      </div>
    {/if}

    <h2 style="font-style: italic !important;">Colecciones</h2>

    <!-- <input bind:value={newCollectionTitle} placeholder="Nuova collezione" /> -->

    <!-- <button on:click={handleCreate}>Crea</button> -->

    <div class="collections">
      {#each allCollections as col}
        <div
          class="collection {activeCollectionId === col.id
            ? 'active'
            : ''} {col.isDemo ? 'demo' : ''}"
          on:click={() => (activeCollectionId = col.id)}
        >
          <strong>{col.title}</strong><br />

          <small>{col.items.length} elementos</small>
        </div>
      {/each}
    </div>

    <button class="import-btn" on:click={() => fileInput.click()}>
      ↑ Importar colección
    </button>

    <input
      type="file"
      accept=".json"
      bind:this={fileInput}
      style="display:none"
      on:change={handleImport}
    />
  </aside>
</div>

{#if showPrint && printCollection}
  <PrintA4
    collection={printCollection}
    onClose={() => {
      showPrint = false;
      printCollection = null;
    }}
  />
{/if}

<style>
  textarea {
    overflow: hidden;
    resize: none; /* importantissimo */
  }

  input {
    background-color: #eee4e4 !important;
  }

  .layout {
    display: grid;
    grid-template-columns: 3fr 1fr;
    height: 100vh;
    font-family: system-ui;
    overflow: hidden;
  }

  .main {
    padding: 0.5rem 0.1rem;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: normal !important;
    background: #eee4e4;
    overflow-y: auto;
    height: 100%;
  }

  .main h2 {
    font-family: "alagard", monospace !important;
    color: rgb(203, 68, 62);
  }

  .sidebar {
    border-left: 1px solid var(--text);
    padding: 1rem;
    height: 100%;
    overflow: auto;
    background-color: #eee4e4;
  }

  .sidebar h2 {
    font-family: "alagard", monospace !important;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 0.5rem;
  }

  .skeleton-card {
    padding: 0.25em;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    box-shadow: 2px 2px 5px rgba(86, 93, 190, 0.3);
    border: 1px solid rgba(86, 93, 190, 0.1);
  }

  .sk-img,
  .sk-line {
    background: linear-gradient(
      100deg,
      rgba(86, 93, 190, 0.08) 40%,
      rgba(86, 93, 190, 0.18) 50%,
      rgba(86, 93, 190, 0.08) 60%
    );
    background-size: 200% 100%;
    animation: shimmer 1.4s linear infinite;
  }

  .sk-img {
    aspect-ratio: 4 / 5;
  }

  .sk-line {
    height: 0.7rem;
    width: 80%;
  }

  .sk-line.short {
    width: 40%;
  }

  @keyframes shimmer {
    to {
      background-position: -200% 0;
    }
  }

  .filler {
    min-height: 120px;
    border: 1px dotted var(--text);
    background: repeating-linear-gradient(
      45deg,
      transparent 0 8px,
      rgba(86, 93, 190, 0.07) 8px 9px
    );
  }

  .filler-map {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-family: "alagard", monospace;
    font-size: 0.8rem;
    line-height: 1.2;
    color: rgb(203, 68, 62);
    cursor: pointer;
  }

  .filler-map:hover {
    background: var(--text);
    color: #eee4e4;
  }

  .collection-header {
    display: flex;
    align-items: start;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .collection-layout {
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: calc(100vh - 140px);
    min-height: 0;
    gap: 1rem;
  }

  .collection-items,
  .collection-map {
    min-height: 0;
    overflow: auto;
  }

  .collections {
    margin-top: 1rem;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: normal !important;
    line-height: 1;
  }

  .collection {
    position: relative;
    padding: 0.6rem;
    border: 1px solid rgb(203, 68, 62);
    margin-bottom: 0.5rem;
    cursor: pointer;
    border-radius: 8px;
  }

  .collection strong {
    font-family: "alagard", monospace !important;
  }
  .collection:hover {
    border-style: dashed;
    border-color: rgb(203, 68, 62);
  }

  .collection.demo {
    background: var(--text);
    color: #eee4e4;
  }
  .collection.demo:hover {
    background: rgb(203, 68, 62);
    color: #eee4e4;
    border-color: var(--text);
  }

  .collection.active {
    background: rgb(203, 68, 62);
    color: #eee4e4;
  }

  .delete-btn {
    cursor: pointer;
    font-family: "Source Code Pro", monospace !important;
    font-style: italic !important;
    color: #eee4e4;
    font-size: 0.65rem;
    line-height: 0.85rem;
    background-color: var(--text);
    border-color: var(--text);
    font-weight: 200;
    margin: 0.1rem;
  }

  .overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    backdrop-filter: blur(1px);
  }

  .modal {
    background: #eee4e4;
    padding: 1.2rem;
    border-radius: 6px;
    width: 320px;
    max-height: 80vh;
    overflow: auto;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
  }

  .presentation {
    min-height: 20px;
    font-family: "Source Code Pro", monospace !important;
    font-size: 0.7rem;
    font-weight: 200;
    line-height: 1.05rem;
    padding: 0.35rem;
    background-color: none;
    color: var(--text);
    border-bottom: 1px dotted var(--text);

    opacity: 1;
    transform: translateY(0);
    transition:
      max-height 0.35s ease,
      opacity 0.25s ease,
      transform 0.35s ease;

    overflow: hidden;
  }

  .presentation.compact {
    max-height: 0;
    opacity: 0;
    padding-top: 0;
    padding-bottom: 0;
    margin: 0;
    transform: translateY(-20px);
  }

  h3 {
    margin-bottom: 0.8rem;
  }

  h2 {
    font-size: 1rem;
    font-weight: 500;
    letter-spacing: -0.02em;
    margin: 0.15rem;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: normal !important;
    color: var(--text);
  }

  h1 {
    font-size: 1.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    margin: 1rem;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    color: var(--text);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .collection-btn {
    display: flex;
    justify-content: space-between;
    padding: 0.5rem;
    border: 1px solid var(--text);
    border-radius: 6px;
    cursor: pointer;
    color: var(--text);
    background: #eee4e4;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
  }

  .collection-btn:hover {
    background: #f5f5f5;
  }

  .collection-meta {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    flex: 1;
  }

  .title-input {
    font-size: 2.2rem;
    line-height: 1;
    font-weight: bold;
    border: none;
    width: 100%;
    outline: none;
    background: transparent;
    font-family: "alagard", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    color: rgb(203, 68, 62);
  }

  .volver {
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    color: #eee4e4;
    font-size: 0.65rem;
    line-height: 0.85rem;
    background-color: var(--text);
    border-color: var(--text);
    font-weight: 200;
    margin: 0.1rem;
  }

  .description-input {
    font-size: 0.8rem;
    border: none;
    outline: none;
    resize: none;
    color: var(--text) !important;
    background-color: #eee4e4;
    border: 1px dotted var(--text);
    border-radius: 6px;
    padding: 6px;
  }

  .divider {
    text-align: center;
    margin: 0.8rem 0;
    font-size: 0.8em;
    color: var(--text);
  }

  .create {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .create input {
    padding: 0.4rem;
    border: 1px solid var(--text);
    background-color: #eff0f5;
    color: var(--text) !important;
    border-radius: 6px;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    font-size: 0.75rem;
  }

  .create-btn {
    background: var(--text);
    color: #eee4e4;
    border-color: var(--text);
    padding: 0.5rem;
    border-radius: 6px;
    cursor: pointer;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
  }

  .import-btn {
    display: none;

    background: #eee4e4;
    color: var(--text);
    border: none;
    padding: 0.5rem;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.75rem;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    text-decoration: underline;
  }

  .print-btn {
    position: relative;
    z-index: 9999;
    cursor: pointer;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    color: #eee4e4;
    font-size: 0.65rem;
    line-height: 0.85rem;
    background-color: var(--text);
    border-color: var(--text);
    font-weight: 200;
    margin: 0.1rem;
  }

  .export-btn {
    display: none;

    position: relative;
    z-index: 9999;
    cursor: pointer;
    font-family: "Source Code Pro", monospace !important;
    font-optical-sizing: auto !important;
    font-style: italic !important;
    color: #eee4e4;
    font-size: 0.65rem;
    line-height: 0.85rem;
    background-color: var(--text);
    border-color: var(--text);
    font-weight: 200;
    margin: 0.1rem;
  }

  .share-status {
    font-size: 0.65rem;
    font-style: italic;
    color: rgb(203, 68, 62);
    margin: 0.1rem;
  }

  .notice {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    margin: 0.8rem 0.2rem;
    padding: 0.6rem 0.8rem;
    border: 1px dashed rgb(203, 68, 62);
    border-radius: 6px;
    font-size: 0.7rem;
    line-height: 1.3;
    color: var(--text);
  }

  .notice p {
    margin: 0;
    flex: 1;
  }

  .notice button {
    border: none;
    background: none;
    color: rgb(203, 68, 62);
    cursor: pointer;
  }

  .range {
    font-size: 0.75rem;
    color: var(--text);
    margin-bottom: 0.5rem;
    letter-spacing: 0.02em;
  }

  .pages {
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 2rem 0;
  }

  .pages button {
    border: 1px solid transparent;
    background: transparent;
    padding: 0.35rem 0.6rem;
    cursor: pointer;
    color: var(--text);
    font-family: "alagard";
    transition: all 0.15s ease;
  }

  .pages button:hover:not(:disabled) {
    border-color: rgb(203, 68, 62);
  }

  .pages button.active {
    background: rgb(203, 68, 62);
    color: white;
    border-color: rgb(203, 68, 62);
    border-radius: 5px;
  }

  .pages button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .ellipsis {
    padding: 0 0.25rem;
    color: var(--text);
  }

  .bottom-sheet {
    display: none;
  }
  .collection-layout {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .mobile-tabs {
    display: none;
  }
  .floating-map-btn {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 9999;
    border: 1px solid var(--text);
    background: var(--text);
    color: #eee4e4;
    padding: 0.7rem 1rem;
    border-radius: 999px;
    font-family: "Source Code Pro", monospace;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .map-overlay {
    position: fixed;
    inset: 0;
    z-index: 99999;

    background: black;
  }

  .close-map {
    position: absolute;
    top: 1rem;
    right: 1rem;
    z-index: 100000;
    width: 40px;
    height: 40px;
    border: none;
    border-radius: 99px;
    background: #eee4e4;
    color: rgb(0, 0, 0);
    cursor: pointer;
    font-size: 1rem;
    font-weight: bolder;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.35rem;
    margin-top: 2.5rem;
    margin-bottom: 1rem;
    font-family: "Source Code Pro", monospace;
  }

  .filters button {
    font-size: 0.65rem;
    line-height: 0.75rem;
    letter-spacing: 0.08em !important;
    font-weight: 200 900 !important;
    font-optical-sizing: auto !important;
    font-style: normal !important;
    padding: 0.3rem 0.55rem;
    border: 1px solid var(--text);
    background: transparent;
    color: rgb(203, 68, 62);
    cursor: pointer;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    transition:
      background 0.15s ease,
      transform 0.1s ease,
      opacity 0.15s ease;
    border-radius: 5px;
    font-family: "alagard", monospace;
  }

  .filters button:hover {
    transform: translateY(-1px);
  }

  .filters button.active {
    color: #eee4e4;
    opacity: 1;
  }

  .category-info {
    margin-bottom: 1.5rem;
    padding: 0.8rem;
  }

  .category-info h3 {
    margin: 0 0 0.35rem 0;
    font-family: "alagard", monospace;
    font-size: 1rem;
    color: var(--text);
  }

  .category-info p {
    margin: 0;
    font-family: "Source Code Pro", monospace !important;
    font-size: 0.7rem;
    font-weight: 500;
    line-height: 1.12;
    color: var(--text);
    opacity: 0.8;
  }

  @media (max-width: 768px) {
    .pages {
      margin-bottom: 5rem;
    }
    .collection-layout {
      margin-bottom: 5rem;
    }
    .collection-header {
      flex-direction: column;
      align-items: stretch;
      padding: 0.4rem;
    }
    .grid {
      grid-template-columns: 1fr 1fr;
      gap: 0.35rem;
    }
    .layout {
      display: block;
      height: 100dvh;
    }
    .sidebar {
      display: none;
    }
    .grid {
      grid-template-columns: 1fr 1fr;
      gap: 0.35rem;
    }
    .bottom-sheet {
      display: block;
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      height: 58px;
      background: var(--text);
      border-top: 5px solid #eff0f5;
      transition: height 0.25s ease;
      z-index: 99999;
      font-family: "Source Code Pro", monospace;
    }
    .bottom-sheet button {
      color: #eff0f5;
      font-weight: 600;
    }
    .bottom-sheet.open {
      height: 70vh;
    }
    .sheet-handle {
      width: 100%;
      height: 58px;
      border: none;
      background: transparent;
      font-family: "Source Code Pro", monospace;
      color: var(--text);
    }
    .sheet-content {
      overflow-y: auto;
      height: calc(70vh - 58px);
      padding: 0.5rem;
      background: white;
    }
    .collection-layout {
      display: block;
      height: auto;
    }
    .mobile-tabs {
      display: flex;
      gap: 0.5rem;
      position: sticky;
      top: 0;
      z-index: 2;
      margin-bottom: 0;
      padding: 0.4rem 0;
      background: #eee4e4;
    }
    .mobile-tabs button {
      flex: 1;
      border: 1px solid var(--text);
      background: #eee4e4;
      padding: 0.5rem;
      font-family: inherit;
      color: var(--text);
    }
    .mobile-tabs button.active {
      background: var(--text);
      color: white;
    }
    .hidden-mobile {
      display: none;
    }
    .collection-map {
      height: calc(100dvh - 58px - 3.25rem);
      min-height: 320px;
      overflow: hidden;
    }
    .collection-items {
      overflow: visible;
    }
  }
</style>
