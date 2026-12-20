export function currentHeadingIndex(positions, activationLine, atBottom) {
    if (atBottom) return positions.length - 1;
    let current = 0;
    for (let index = 0; index < positions.length; index++) {
        if (positions[index] <= activationLine) current = index;
    }
    return current;
}

export function initPageMap() {
    const navigation = document.querySelector('nav[aria-label="Page navigation"]');
    if (!navigation) return;

    const sidebar = navigation.closest('.sidebar');
    const details = navigation.closest('details');
    const entries = Array.from(navigation.querySelectorAll('a'), (link) => ({
        link,
        heading: document.getElementById(decodeURIComponent(link.hash.slice(1))),
    }));
    let currentIndex = -1;
    let scheduled = false;
    let revealCurrent = false;

    function update() {
        scheduled = false;
        const documentHeight = document.documentElement.scrollHeight;
        const atBottom = documentHeight > window.innerHeight
            && window.scrollY + window.innerHeight >= documentHeight - 2;
        const positions = entries.map(({ heading }) => heading.getBoundingClientRect().top);
        const index = currentHeadingIndex(positions, Math.min(48, window.innerHeight * 0.25), atBottom);
        if (index !== currentIndex) {
            if (currentIndex >= 0) entries[currentIndex].link.removeAttribute('aria-current');
            entries[index].link.setAttribute('aria-current', 'location');
            currentIndex = index;
            revealCurrent = true;
        }

        if (revealCurrent && details.open && sidebar.scrollHeight > sidebar.clientHeight) {
            const bounds = sidebar.getBoundingClientRect();
            const linkBounds = entries[index].link.getBoundingClientRect();
            const margin = bounds.height * 0.2;
            if (linkBounds.top < bounds.top + margin || linkBounds.bottom > bounds.bottom - margin) {
                sidebar.scrollTop += (linkBounds.top + linkBounds.bottom - bounds.top - bounds.bottom) / 2;
            }
        }
        revealCurrent = false;
    }

    function scheduleUpdate() {
        if (!scheduled) {
            scheduled = true;
            window.requestAnimationFrame(update);
        }
    }

    sidebar.addEventListener('toggle', () => {
        revealCurrent = true;
        scheduleUpdate();
    }, true);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', () => {
        revealCurrent = true;
        scheduleUpdate();
    });
    scheduleUpdate();
}
