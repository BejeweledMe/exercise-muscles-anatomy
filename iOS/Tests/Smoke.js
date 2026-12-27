// Run only for an explicit -AtlasSmoke launch in the Debug simulator.
// Exercise v4's own event handlers. These are DOM events, not physical touches.
window.addEventListener("atlas-ready", async () => {
    const start = performance.now();
    const result = {ok: false, step: "load", viewport: [innerWidth, innerHeight]};
    const one = selector => document.querySelector(selector);
    const all = selector => Array.from(document.querySelectorAll(selector));
    const check = (ok, reason) => { if (!ok) throw new Error(reason); };
    const click = selector => {
        const button = one(selector);
        check(button && !button.disabled, selector);
        button.click();
    };
    function input(selector, value, event = "input") {
        const control = one(selector);
        control.value = value;
        control.dispatchEvent(new Event(event, {bubbles: true}));
    }
    const pressed = button => button.getAttribute("aria-pressed") === "true";
    // Bound each wait so a stalled renderer cannot resume clicking after timeout.
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Timeout")), 55000);
    });
    const wait = schedule => Promise.race([new Promise(schedule), timeout]);
    const frame = () => wait(resolve => requestAnimationFrame(resolve));
    const paused = () => one("#play").title === "Воспроизвести";
    const pose = () => Number(one("#seek").value);
    const guide = () => one("#diagram path")?.getAttribute("d");

    async function verify() {
        while (!one("#loading")?.hidden) {
            check(!one("#loading button"), one("#loading")?.textContent);
            await wait(resolve => setTimeout(resolve, 80));
        }
        const canvas = one("#world");
        result.renderer = canvas.getContext("webgl2") ? "webgl2" : "2d";
        const choices = all("#choices button[data-id]");
        result.exercises = new Set(choices.map(b => b.dataset.id)).size;
        check(choices.length === 28 && result.exercises === 28, "Catalogue");
        click("#list");
        input("#library input", "штанги в наклоне");
        check(one("#library .count").textContent === "1", "Exercise search");
        input("#library input", "");
        const thumbnails = all("#choices img");
        await wait((resolve, reject) => Promise.all(thumbnails.map(image => image.decode())).then(resolve, reject));
        result.thumbnails = thumbnails.filter(image => image.naturalWidth > 0).length;
        check(result.thumbnails === 28, "Thumbnails");
        input("#filter-group", "Руки", "change");
        check(one("#choices section:not([hidden])").dataset.group === "Руки", "Filter");
        input("#filter-group", "", "change");
        click('#choices [data-id="pulldown"]');
        click('#views [data-index="0"]');

        result.step = "playback";
        input("#seek", "180");
        click("#play");
        // Read the actual pixels in the same frame as v4's render, before WebGL
        // discards its drawing buffer. The sampling canvas never enters the page.
        const sample = document.createElement("canvas");
        sample.width = sample.height = 96;
        const ctx = sample.getContext("2d");
        function pixels() {
            ctx.clearRect(0, 0, 96, 96);
            ctx.drawImage(canvas, 0, 0, 96, 96);
            const data = ctx.getImageData(0, 0, 96, 96).data;
            check(data.some((v, i) => i % 4 === 3 && v > 0), "Blank frame");
            return new Uint32Array(data.buffer);
        }
        await frame();
        await frame();
        result.canvas = [canvas.width, canvas.height];
        const first = pixels(), initialPose = pose(), initialPath = guide();
        while (Math.abs(pose() - initialPose) < 60) await frame();
        const second = pixels();
        result.changedPixels = second.filter((pixel, i) => first[i] !== pixel).length;
        check(result.changedPixels > 0 && initialPath && guide() !== initialPath, "Animation");
        click("#play");
        const frozen = pose();
        await frame();
        await frame();
        check(paused() && pose() === frozen, "Pause");
        click('[data-phase="1"]');
        check(pose() === 740 && one("#current").textContent === "Возврат", "Second phase");
        click('[data-phase="0"]');
        check(pose() === 240 && one("#current").textContent === "Тяга", "First phase");
        input("#seek", "420");
        check(paused() && pose() === 420, "Scrub");
        await frame();
        const beforeZoom = guide();
        click('#tech [data-action="in"]');
        await frame();
        check(guide() !== beforeZoom, "Zoom");
        click('#tech [data-action="home"]');
        click("#guide-switch");
        check(one("#guide-layer").hidden, "Hide guides");
        click("#guide-switch");
        check(!one("#guide-layer").hidden && pressed(one("#guide-switch")), "Show guides");
        click('[data-variant="error_scapula"]');
        check(pose() === 420 && paused(), "Compare on pause");
        click("#instruction");
        check(one("#modal").open && one("#modal").textContent.includes("Когда локти уходят"), "Error note");
        click("#review");
        check(!paused() && one("#speed span").textContent === "0,5×", "Slow review");
        click("#play");
        click("#speed");
        click("#speed-menu button:nth-child(4)");
        check(one("#speed span").textContent === "1×", "Speed");

        result.step = "anatomy";
        click('#views [data-index="1"]');
        click('#layers [data-mode="work"]');
        check(pressed(one('#layers [data-mode="work"]')), "Working muscles");
        click("#browse");
        result.muscles = all("#results button").length;
        check(result.muscles === 103, "Atlas size");
        input('#modal input[type="search"]', "прямая мышца живота");
        check(all("#results button").length === 1, "Russian search");
        input('#modal input[type="search"]', "rectus abdominis");
        check(all("#results button").length === 1, "Latin search");
        click("#results button");
        await frame();
        check(pressed(one('#layers [data-mode="solo"]')) && !one("#tag").hidden, "Isolate");
        check(one("#muscle-name").textContent === "Прямая мышца живота" &&
            ["#origin", "#insertion", "#function"].every(id => one(id).textContent.trim()), "Card");
        click("#mark");
        await frame();
        check(!one("#pins").hidden && pressed(one("#mark")), "Attachments");
        click("#mark");
        click("#hide");
        check(one("#hide").title === "Показать мышцу", "Hide muscle");
        click("#hide");
        check(one("#hide").title === "Скрыть мышцу", "Show muscle");
        one("#close-insights")?.click();
        click('#layers [data-mode="all"]');
        click('#views [data-index="0"]');

        const notes = new Set();
        result.minStage = innerHeight;
        result.modes = result.errorModes = 0;
        for (const choice of choices) {
            result.step = choice.dataset.id;
            click("#list");
            choice.click();
            check(choice.getAttribute("aria-current") === "true", "Exercise");
            const executions = all("#executions button");
            const variants = all("#variants button");
            for (const execution of executions.length ? executions : [null]) {
                execution?.click();
                for (const variant of variants.length ? variants : [null]) {
                    if (variants.length > 1) variant.click();
                    await frame();
                    const stage = one("#stage").getBoundingClientRect();
                    const dock = one("#dock").getBoundingClientRect();
                    result.minStage = Math.min(result.minStage, Math.floor(stage.height));
                    check(stage.height > 160 && stage.width > 240 && dock.bottom <= innerHeight + 1 &&
                        dock.right <= innerWidth + 1 && one("#player").scrollWidth <= innerWidth + 1, "Layout");
                    check((!execution || pressed(execution)) && (!variant || pressed(variant)), "Mode");
                    const active = all('#variant-note span[aria-hidden="false"]');
                    check(active.length === 1 && active[0].dataset.execution === execution?.dataset.execution
                        && active[0].dataset.variant === variant?.dataset.variant, "Selected note");
                    const text = active[0].textContent.trim();
                    check(text && one("#cue").textContent.trim() && one("#work-list button"), "Content");
                    check(paused() && pose() === 210, "Paused pose");
                    notes.add(text);
                    if (variant?.classList.contains("error-variant")) result.errorModes++;
                    result.modes++;
                }
            }
        }
        result.notes = notes.size;
        check(result.modes === 67 && result.notes === 67 && result.errorModes === 21, "Mode counts");
        click("#list");
        click('#choices [data-id="pulldown"]');
        await frame();
        check(paused() && guide() && !one("#modal").open, "Final state");
        result.step = "complete";
        result.ok = true;
    }

    try {
        await verify();
    } catch (error) {
        result.error = String(error);
    } finally {
        clearTimeout(timer);
    }
    result.elapsedMs = Math.round(performance.now() - start);
    window.webkit.messageHandlers.smokeResult.postMessage(JSON.stringify(result));
}, {once: true});
