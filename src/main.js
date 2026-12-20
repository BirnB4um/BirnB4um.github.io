import { createDitherBackground } from './dither.js';
import { initPageMap } from './page-map.js';

const root = document.documentElement;
const themeToggle = document.querySelector('.theme-toggle');
const backToTop = document.querySelector('footer a[href="#top"]');
const themes = window.siteThemes;

let fadeTimer;
function updateBackToTop() {
    window.clearTimeout(fadeTimer);
    const visible = window.scrollY > 300;
    backToTop.classList.toggle('is-visible', visible);
    backToTop.classList.remove('is-idle');
    if (visible) {
        fadeTimer = window.setTimeout(() => backToTop.classList.add('is-idle'), 2500);
    }
}

window.addEventListener('scroll', updateBackToTop, { passive: true });
backToTop.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
});
backToTop.classList.add('back-to-top');
updateBackToTop();

function updateThemeButton() {
    const currentIndex = themes.indexOf(root.dataset.theme);
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const nextTheme = themes[(safeIndex + 1) % themes.length];
    themeToggle.setAttribute('aria-label', `Switch to ${nextTheme} theme`);
    themeToggle.title = `Switch to ${nextTheme} theme`;
}

function initMapState() {
    const mobile = window.matchMedia('(max-width: 850px)').matches;
    document.querySelectorAll('details[data-map]').forEach((details) => {
        const key = `map-state:${details.dataset.map}`;
        let savedState;
        try {
            savedState = localStorage.getItem(key);
        } catch (error) {
            console.warn('Could not read the saved map state:', error);
        }

        if (savedState === 'open' || savedState === 'closed') {
            details.open = savedState === 'open';
        } else {
            details.open = !mobile;
        }

        let previousOpen = details.open;
        details.addEventListener('toggle', () => {
            if (details.open === previousOpen) return;
            previousOpen = details.open;
            try {
                localStorage.setItem(key, details.open ? 'open' : 'closed');
            } catch (error) {
                console.warn('Could not save the map state:', error);
            }
        });
    });
}

themeToggle.addEventListener('click', () => {
    const currentIndex = themes.indexOf(root.dataset.theme);
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const theme = themes[(safeIndex + 1) % themes.length];
    root.dataset.theme = theme;
    updateThemeButton();
    try {
        localStorage.setItem('theme', theme);
    } catch (error) {
        console.warn('Could not save the theme:', error);
    }
});
updateThemeButton();
themeToggle.hidden = false;

document.querySelectorAll('.page-background, [data-dither-background]')
    .forEach(createDitherBackground);

initMapState();
initPageMap();
