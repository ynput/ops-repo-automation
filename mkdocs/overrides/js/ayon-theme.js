/*
 * Header behaviour of the AYON theme, like AYON Docs:
 *   - the theme picker menus (partials/palette.html, and the drawer's in
 *     partials/nav.html): open, close, mark the choice;
 *   - the app menu (partials/app-menu.html): open and close;
 *   - Ctrl+K (Cmd+K on macOS) focuses the search box, with the keys shown in it.
 */
(function () {
    /*
     * Mermaid: Material draws each diagram in a closed shadow root, out of reach
     * of the page's CSS. Mermaid 11 puts arrow labels in a half-transparent box a
     * little wider than the label, which shows as thin lines on its sides;
     * AYON Docs' Mermaid has no such box. Nodes with the `main` class
     * (classDef main) are the highlighted ones: as on AYON Docs, their colour
     * follows the theme, the primary colour as the border and a tint of it as
     * the fill. Give every diagram root a sheet with both rules (adopted sheets
     * survive Material writing the SVG into the root; the page's custom
     * properties reach into the root).
     */
    if ("adoptedStyleSheets" in Document.prototype) {
        const diagramSheet = new CSSStyleSheet();
        diagramSheet.replaceSync(`
            .labelBkg { background-color: transparent !important; }
            .node.main rect, .node.main polygon, .node.main circle, .node.main path {
                stroke: var(--ayon-primary) !important;
                fill: color-mix(in srgb, var(--ayon-primary) 15%, transparent) !important;
            }
        `);
        const attachShadow = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (init) {
            const root = attachShadow.call(this, init);
            // only Material's diagrams use shadow roots here, and the rules only
            // match Mermaid's label box and `main` nodes
            root.adoptedStyleSheets = [...root.adoptedStyleSheets, diagramSheet];
            return root;
        };
    }

    // The pickers: the header's (with the palette inputs) and the drawer's
    // (partials/nav.html), whose menu entries are labels of the same inputs
    const inputs = Array.from(document.querySelectorAll("input[name=__palette]"));
    if (inputs.length) {
        // Material applies the stored choice but doesn't check its input
        const stored = __md_get("__palette");
        const index = stored && inputs[stored.index] ? stored.index : 0;
        inputs[index].checked = true;

        // the drawer's button shows the icon of the choice, and its menu marks it
        const drawer = document.querySelector(".ayon-theme__picker--drawer");
        const showChoice = () => {
            if (!drawer) return;
            const chosen = inputs.findIndex((input) => input.checked);
            drawer.querySelectorAll(".ayon-theme__option").forEach((option) => {
                const on = option.htmlFor === `__palette_${chosen}`;
                option.classList.toggle("ayon-theme__option--chosen", on);
                if (on) {
                    drawer.querySelector(".ayon-theme__button .material-symbols-outlined").textContent =
                        option.dataset.icon;
                }
            });
        };
        showChoice();

        document.querySelectorAll(".ayon-theme__picker").forEach((picker) => {
            const buttons = Array.from(picker.querySelectorAll(".ayon-theme__button"));
            const menu = picker.querySelector(".ayon-theme__menu");
            const setOpen = (open) => {
                menu.hidden = !open;
                buttons.forEach((button) => button.setAttribute("aria-expanded", String(open)));
            };
            buttons.forEach((button) => button.addEventListener("click", () => setOpen(menu.hidden)));
            inputs.forEach((input) => input.addEventListener("change", () => setOpen(false)));
            // Material's palette form cycles the theme on Enter; the menu handles it instead
            picker.addEventListener("keydown", (event) => {
                if (event.key === "Enter") event.stopPropagation();
                if (event.key === "Escape") setOpen(false);
            });
            document.addEventListener("click", (event) => {
                if (!picker.contains(event.target)) setOpen(false);
            });
        });
        inputs.forEach((input) => input.addEventListener("change", showChoice));
    }

    // The app menu (partials/app-menu.html): open, close, and only the open
    // menu's links in the tab order
    document.querySelectorAll(".ayon-apps").forEach((apps) => {
        const button = apps.querySelector(".ayon-apps__button");
        const menu = apps.querySelector(".ayon-apps__menu");
        const links = Array.from(menu.querySelectorAll("a"));
        const setOpen = (open) => {
            menu.hidden = !open;
            button.setAttribute("aria-expanded", String(open));
            links.forEach((link) => (link.tabIndex = open ? 0 : -1));
        };
        button.addEventListener("click", () => setOpen(menu.hidden));
        links.forEach((link) => link.addEventListener("click", () => setOpen(false)));
        apps.addEventListener("keydown", (event) => {
            if (event.key === "Escape") setOpen(false);
        });
        document.addEventListener("click", (event) => {
            if (!apps.contains(event.target)) setOpen(false);
        });
    });

    const form = document.querySelector(".md-search__form");
    const query = document.querySelector(".md-search__input");
    if (form && query) {
        const mac = /Mac|iPhone|iPad/.test(navigator.platform);
        const keys = document.createElement("span");
        keys.className = "ayon-search__keys";
        keys.setAttribute("aria-hidden", "true");
        keys.innerHTML = `<kbd>${mac ? "⌘" : "ctrl"}</kbd><kbd>K</kbd>`;
        form.appendChild(keys);
        // no "Please fill out this field" tooltip on the required empty field
        query.title = "";

        document.addEventListener("keydown", (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                query.focus();
            }
        });
    }
})();

/*
 * Plausible events, the same as AYON Docs sends: the page rating
 * (partials/rating.html) as `Rating: Yes`, `Rating: Partly` or `Rating: No`,
 * a click on its AYON Feedback link as `AYON Feedback`, and the not-found page
 * (404.html) as `404`. Plausible records the page path of every event, so the
 * goals break down by page. The answer is remembered per page in the browser
 * under the same key as AYON Docs (`docs-rating:<path>`), so a visitor rates a
 * page once. Plausible ignores localhost, so nothing is sent from a local server.
 */
(function () {
    function track(event) {
        window.plausible =
            window.plausible ||
            function () {
                (window.plausible.q = window.plausible.q || []).push(arguments);
            };
        window.plausible(event);
    }

    if (document.querySelector("[data-ayon-404]")) track("404");

    const rating = document.querySelector(".ayon-rating");
    if (!rating) return;
    const key = `docs-rating:${window.location.pathname}`;
    const ask = rating.querySelector(".ayon-rating__ask");
    const thanks = rating.querySelector(".ayon-rating__thanks");
    const chosen = rating.querySelector(".ayon-rating__chosen");

    function show(value) {
        const button = rating.querySelector(`[data-rating="${value}"]`);
        if (!button) return;
        chosen.textContent = button.dataset.icon;
        chosen.className = `material-symbols-outlined ayon-rating__chosen ayon-rating__chosen--${button.dataset.tone}`;
        ask.hidden = true;
        thanks.hidden = false;
    }

    let saved = null;
    try {
        saved = window.localStorage.getItem(key);
    } catch (e) {
        // storage blocked: ask again
    }
    if (saved) show(saved);

    rating.querySelectorAll("[data-rating]").forEach((button) => {
        button.addEventListener("click", () => {
            const value = button.dataset.rating;
            show(value);
            track(`Rating: ${value}`);
            try {
                window.localStorage.setItem(key, value);
            } catch (e) {
                // storage blocked: the rating is still sent
            }
        });
    });
    const feedback = rating.querySelector(".ayon-rating__more a");
    if (feedback) feedback.addEventListener("click", () => track("AYON Feedback"));

    // The bar above the title (partials/addon-docs.html): the addon's other docs, from the
    // file AYON Docs publishes. Without an entry for this site, or without the file, it stays hidden.
    const bar = document.querySelector(".ayon-docs");
    if (bar && location.protocol !== "file:") {
        fetch(bar.dataset.src)
            .then((response) => (response.ok ? response.json() : {}))
            .then((sites) => {
                const site = Object.hasOwn(sites, bar.dataset.site) ? sites[bar.dataset.site] : null;
                if (!site) return;
                const api = bar.querySelector(".ayon-docs__item--current");
                site.docs.forEach(({ label, icon, url }) => {
                    const link = document.createElement("a");
                    link.className = "ayon-docs__item";
                    link.href = url;
                    const symbol = document.createElement("span");
                    symbol.className = "material-symbols-outlined";
                    symbol.setAttribute("aria-hidden", "true");
                    symbol.textContent = icon;
                    link.append(symbol, label);
                    bar.insertBefore(link, api);
                });
                bar.hidden = false;
            })
            .catch(() => {});
    }
})();
