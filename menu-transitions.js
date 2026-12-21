/* MIRA — Transiciones del menú de módulos (usa manejarBotonFlotanteReapertura de app.js) (extraído de app.js el 2026-12-21; se carga después de app.js). */
(function inicializarTransicionesMenuModulos() {
    const sidebar = document.querySelector('#mainSidebar .neo-tactile-sidebar');
    if (!sidebar || sidebar.dataset.miraDisclosureReady === 'true') return;
    sidebar.dataset.miraDisclosureReady = 'true';

    const moduleDetails = () => Array.from(sidebar.querySelectorAll(':scope .sidebar-content > details.custom-dropdown'));
    const restoreContent = details => {
        const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
        const content = details?._miraDropdownContent;
        if (content && flyout?.contains(content)) {
            details.appendChild(content);
            content.classList.remove('mira-floating-content');
        }
        if (flyout) flyout.remove();
        if (details) {
            details.classList.remove('mira-floating-active');
            details.open = false;
            details.querySelector(':scope > summary')?.setAttribute('aria-expanded', 'false');
        }
    };
    const closeAllFloating = except => {
        moduleDetails().forEach(item => {
            if (item !== except && item.classList.contains('mira-floating-active')) restoreContent(item);
        });
    };
    const openFloating = details => {
        closeAllFloating(details);
        const summary = details.querySelector(':scope > summary');
        const content = details.querySelector(':scope > .dropdown-content');
        if (!summary || !content) return;
        details._miraDropdownContent = content;
        const flyout = document.createElement('div');
        flyout.className = 'mira-module-flyout';
        flyout.setAttribute('role', 'region');
        flyout.setAttribute('aria-label', summary.innerText.trim());
        flyout.appendChild(content);
        const positionFlyout = () => {
            const viewport = window.visualViewport;
            const viewportTop = viewport?.offsetTop || 0;
            const viewportHeight = viewport?.height || window.innerHeight;
            const sidebarRect = sidebar.getBoundingClientRect();
            const summaryRect = summary.getBoundingClientRect();
            const maxHeight = Math.min(Math.round(viewportHeight * .76), 720);
            flyout.style.maxHeight = maxHeight + 'px';
            const actualHeight = Math.min(Math.max(flyout.scrollHeight, 1), maxHeight);
            const preferredTop = summaryRect.top - sidebarRect.top - 8;
            const maxTop = Math.max(8, viewportTop + viewportHeight - actualHeight - 10 - sidebarRect.top);
            flyout.style.top = Math.max(8, Math.min(preferredTop, maxTop)) + 'px';
        };
        positionFlyout();
        flyout._miraPosition = positionFlyout;
        sidebar.appendChild(flyout);
        content.classList.add('mira-floating-content');
        details.classList.add('mira-floating-active');
        details.open = true;
        summary.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(() => flyout.classList.add('is-visible'));
    };
    moduleDetails().forEach(details => {
        details.querySelector(':scope > summary')?.setAttribute('aria-expanded', String(details.open));
        details._miraDropdownContent = details.querySelector(':scope > .dropdown-content');
    });

    sidebar.addEventListener('click', event => {
        const summary = event.target.closest('.sidebar-content > details.custom-dropdown > summary');
        if (!summary || !sidebar.contains(summary)) return;
        const details = summary.parentElement;
        if (details.classList.contains('module-access-restricted')) return;
        const content = details._miraDropdownContent || details.querySelector(':scope > .dropdown-content');
        if (!content) return;
        event.preventDefault();

        const rootSidebar = document.getElementById('mainSidebar');
        const railMode = rootSidebar?.classList.contains('collapsed');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Al seleccionar un módulo desde el menú completo, el rail se recoge
        // y el contenido pasa al panel flotante, igual que en la referencia.
        if (!railMode) {
            rootSidebar?.classList.add('collapsed');
            const toggle = document.getElementById('sidebarToggleBtn');
            toggle?.setAttribute('aria-expanded', 'false');
            toggle?.setAttribute('aria-label', 'Expandir menú lateral');
            if (toggle) toggle.title = 'Expandir menú';
            closeAllFloating();
            requestAnimationFrame(() => openFloating(details));
            if (typeof manejarBotonFlotanteReapertura === 'function') manejarBotonFlotanteReapertura(true);
            return;
        }

        if (railMode) {
            if (details.classList.contains('mira-floating-active')) {
                const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
                if (flyout) {
                    flyout.classList.remove('is-visible');
                    window.setTimeout(() => restoreContent(details), reducedMotion ? 0 : 300);
                } else restoreContent(details);
            } else openFloating(details);
            return;
        }

        if (details.classList.contains('mira-floating-active')) restoreContent(details);
        if (!details.open) {
            moduleDetails().forEach(other => {
                if (other !== details) {
                    other.open = false;
                    other.querySelector(':scope > summary')?.setAttribute('aria-expanded', 'false');
                }
            });
            details.open = true;
            summary.setAttribute('aria-expanded', 'true');
            return;
        }

        // Cierre sin animar max-height: evita lecturas/escrituras de layout
        // y el reflow forzado que producía jank en Safari móvil.
        details.open = false;
        delete details.dataset.miraClosing;
        content.style.removeProperty('max-height');
        summary.setAttribute('aria-expanded', 'false');
    });

    // Si se contrae con un módulo abierto, se convierte en panel lateral flotante.
    document.getElementById('sidebarToggleBtn')?.addEventListener('click', () => {
        const root = document.getElementById('mainSidebar');
        requestAnimationFrame(() => {
            if (root?.classList.contains('collapsed')) {
                const opened = moduleDetails().find(item => item.open && !item.classList.contains('module-access-restricted'));
                if (opened) openFloating(opened);
            } else {
                const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
                if (active) restoreContent(active);
            }
        });
    });
    window.addEventListener('resize', () => {
        const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
        if (active && document.getElementById('mainSidebar')?.classList.contains('collapsed')) {
            const summary = active.querySelector(':scope > summary');
            const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
            if (summary && flyout) {
                flyout._miraPosition?.();
            }
        }
    }, { passive: true });
    window.visualViewport?.addEventListener('resize', () => {
        const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
        const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
        if (active && flyout) flyout._miraPosition?.();
    }, { passive: true });
})();
