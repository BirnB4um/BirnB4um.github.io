document.documentElement.classList.add('back-to-top-ready');
window.siteThemes = ['purple', 'blue', 'light'];

try {
    const theme = localStorage.getItem('theme');
    if (window.siteThemes.includes(theme)) {
        document.documentElement.dataset.theme = theme;
    } else {
        document.documentElement.dataset.theme = 'purple';
    }
} catch (error) {
    console.warn('Could not read the saved theme:', error);
}
