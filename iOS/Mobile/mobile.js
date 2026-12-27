// Reuse v4's actual elements and handlers. The player remains mounted on rotation.
(() => {
    const byId = id => document.getElementById(id);
    const player = byId("player");
    const header = document.querySelector("header");
    const library = byId("library");
    const choices = byId("choices");
    // The full set of local thumbnails is small enough to preload before the first scroll.
    for (const thumbnail of choices.querySelectorAll("img")) thumbnail.loading = "eager";
    const modal = byId("modal");
    const comparison = byId("comparison");
    const listButton = byId("list");
    const instruction = byId("instruction");

    const dock = document.createElement("nav");
    dock.id = "dock";
    dock.setAttribute("aria-label", "Разделы");
    const insightsButton = document.createElement("button");
    insightsButton.id = "muscles-button";
    insightsButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5"/></svg>Мышцы';
    listButton.append("Упражнения");
    instruction.querySelector("span").textContent = "Разбор";
    dock.append(listButton, instruction, insightsButton);
    player.prepend(header);
    document.querySelector(".logo").after(byId("title"));
    document.querySelector(".title-row").remove();
    player.append(comparison, dock);

    // The original card and working-muscle list stay live inside a bottom sheet.
    const insights = document.createElement("dialog");
    insights.id = "insights";
    insights.setAttribute("aria-labelledby", "sheet-title");
    insights.innerHTML = '<div class="modal-title"><h2 id="sheet-title">Мышцы</h2><button id="close-insights" aria-label="Закрыть">×</button></div>';
    insights.append(byId("mechanics-info"), document.querySelector(".under"), document.querySelector(".note"));
    document.body.append(insights);
    const openInsights = (cardFirst = false) => {
        insights.classList.toggle("card-first", cardFirst);
        insights.showModal();
        insights.scrollTop = 0;
    };
    insightsButton.onclick = () => openInsights(player.classList.contains("anatomy-tab"));
    byId("tag").addEventListener("click", () => openInsights(true));
    byId("close-insights").onclick = () => insights.close();
    insights.addEventListener("click", event => {
        if (event.target === insights || event.target.closest("#hide, #mark, #work-list button")) {
            insights.close();
        }
    });
    modal.addEventListener("click", event => {
        if (event.target.closest("#results button")) insights.close();
    });
    // Wide phones show one panel at a time too. The original switches panels
    // on a successful 3D pick only below its 760 px phone breakpoint.
    const tech = byId("tech");
    tech.addEventListener("pointerup", event => {
        if (innerWidth <= 760 || event.target.closest("button, .control, .switch")) return;
        const changed = new MutationObserver(() => {
            changed.disconnect();
            byId("views").querySelector('[data-index="1"]').click();
        });
        changed.observe(byId("muscle-name"), {childList: true});
        setTimeout(() => changed.disconnect(), 0);
    }, {capture: true});

    // Keep variants available in the enlarged player without covering the model.
    const compare = document.createElement("button");
    compare.id = "compare";
    compare.textContent = "Варианты";
    compare.setAttribute("aria-controls", "comparison");
    compare.setAttribute("aria-expanded", "false");
    compare.onclick = () => {
        const expanded = player.classList.toggle("comparing");
        compare.setAttribute("aria-expanded", String(expanded));
    };
    player.append(compare);
    player.addEventListener("click", event => {
        if (event.target.closest(".grow") && player.classList.contains("comparing")) compare.click();
    });
    choices.addEventListener("click", () => { comparison.scrollTop = 0; });

    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Поиск упражнения";
    search.setAttribute("aria-label", "Поиск упражнения");
    library.querySelector(".filter-row").before(search);
    const filter = byId("filter-group");
    const normalize = value => value.toLowerCase().replaceAll("ё", "е").trim();
    function filterExercises() {
        const query = normalize(search.value);
        let count = 0;
        for (const section of choices.children) {
            let matches = 0;
            for (const button of section.querySelectorAll("button")) {
                button.hidden = !normalize(button.querySelector("b").textContent).includes(query);
                if (!button.hidden) matches++;
            }
            section.hidden = !matches || (filter.value && filter.value !== section.dataset.group);
            if (!section.hidden) count += matches;
        }
        library.querySelector(".count").textContent = count;
        choices.scrollTop = 0;
    }
    search.oninput = filterExercises;
    filter.addEventListener("change", filterExercises);
    new MutationObserver(() => {
        const open = library.classList.contains("open-lib");
        player.inert = open;
        if (!open) {
            search.blur();
            if (search.value) {
                search.value = "";
                filterExercises();
            }
        }
    }).observe(library, {attributes: true, attributeFilter: ["class"]});

    // A keyboard changes the visual viewport, not the layout viewport.
    function updateKeyboard() {
        const height = window.visualViewport?.height ?? innerHeight;
        document.documentElement.style.setProperty("--visible", height + "px");
    }
    window.visualViewport?.addEventListener("resize", updateKeyboard);
    updateKeyboard();

    // The v4 renderer calls frame() before hiding #loading. Wait for paint too.
    const loading = byId("loading");
    const status = window.webkit?.messageHandlers.atlasStatus;
    const observer = new MutationObserver(report);
    function report() {
        if (loading.hidden) {
            observer.disconnect();
            requestAnimationFrame(() => requestAnimationFrame(() => {
                status?.postMessage("ready");
                window.dispatchEvent(new Event("atlas-ready"));
            }));
        } else if (loading.querySelector("button")) {
            observer.disconnect();
            status?.postMessage("failed");
        }
    }
    observer.observe(loading, {attributes: true, childList: true});
    report();
})();
