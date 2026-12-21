import { createDitherBackground } from './dither.js';
import { initPageMap } from './page-map.js';

const root = document.documentElement;
const themeToggle = document.querySelector('.theme-toggle');
const ditherToggle = document.querySelector('.dither-toggle');
const backToTop = document.querySelector('footer a[href="#top"]');
const themes = window.siteThemes;

function updateDitherButton(enabled) {
    const action = enabled ? 'Disable' : 'Enable';
    ditherToggle.setAttribute('aria-pressed', String(enabled));
    ditherToggle.setAttribute('aria-label', `${action} background dithering animation`);
    ditherToggle.title = `${action} background dithering animation`;
}

let ditherAnimationEnabled = true;
try {
    const savedAnimation = localStorage.getItem('dither-animation');
    if (savedAnimation === 'on' || savedAnimation === 'off') {
        ditherAnimationEnabled = savedAnimation === 'on';
    }
} catch (error) {
    console.warn('Could not read the saved dithering animation setting:', error);
}
root.dataset.ditherAnimation = ditherAnimationEnabled ? 'on' : 'off';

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

ditherToggle.addEventListener('click', () => {
    ditherAnimationEnabled = !ditherAnimationEnabled;
    root.dataset.ditherAnimation = ditherAnimationEnabled ? 'on' : 'off';
    updateDitherButton(ditherAnimationEnabled);
    try {
        localStorage.setItem('dither-animation', ditherAnimationEnabled ? 'on' : 'off');
    } catch (error) {
        console.warn('Could not save the dithering animation setting:', error);
    }
});
updateDitherButton(ditherAnimationEnabled);
ditherToggle.hidden = false;

document.querySelectorAll('.page-background, [data-dither-background]')
    .forEach(createDitherBackground);

initMapState();
initPageMap();
