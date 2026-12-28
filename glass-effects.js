/* The header: mobile menu, active link, language selects, the folding contact
   strip. (Everything that moves on the page itself lives in
   src/modules/ui/motion.js and src/modules/stage.) */

window.toggleMobileMenu = function () {
    const button = document.querySelector('.glass-toggle');
    const open = button.classList.toggle('active');
    button.setAttribute('aria-expanded', String(open));
    document.getElementById('mobileMenu').classList.toggle('active', open);
    document.body.classList.toggle('menu-open', open);
};

window.closeMobileMenu = function () {
    const button = document.querySelector('.glass-toggle');
    button?.classList.remove('active');
    button?.setAttribute('aria-expanded', 'false');
    document.getElementById('mobileMenu')?.classList.remove('active');
    document.body.classList.remove('menu-open');
};

// toggleLogin / closeLogin live in src/modules/auth/auth-ui.js

document.addEventListener('click', (event) => {
    const mobileMenu = document.getElementById('mobileMenu');
    const nav = document.querySelector('nav');
    // the sheet itself stays open: its links and buttons close it, the language select does not
    if (mobileMenu?.classList.contains('active') && !nav.contains(event.target) && !mobileMenu.contains(event.target)) window.closeMobileMenu();
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') window.closeMobileMenu();
});

// the menu takes over from the links below 1100px (see style.css)
const MENU_BREAKPOINT = 1100;
window.addEventListener('resize', () => {
    if (window.innerWidth > MENU_BREAKPOINT) window.closeMobileMenu();
});

document.addEventListener('DOMContentLoaded', () => {
    const navLinks = document.querySelectorAll('.nav-glass-item');
    navLinks.forEach((link) => {
        link.addEventListener('click', () => {
            navLinks.forEach((el) => el.classList.toggle('active', el === link));
            window.closeMobileMenu();
        });
    });
    const hash = window.location.hash;
    if (['', '#home', '#en', '#ru', '#uz'].includes(hash)) {
        document.querySelectorAll('.lng_nav_home.nav-glass-item').forEach((link) => link.classList.add('active'));
    }

    // the page has two language selects (bar and menu): they always agree
    const langSelects = document.querySelectorAll('.lang_change');
    langSelects.forEach((select) => {
        select.addEventListener('change', () => langSelects.forEach((other) => { other.value = select.value; }));
    });
});

// Fold the header's contact strip away on phones once the page scrolls
// (style.css only applies .header-condensed at 768px and below).
(function () {
    const root = document.documentElement;
    let ticking = false;
    const update = () => {
        root.classList.toggle('header-condensed', window.scrollY > 24);
        ticking = false;
    };
    window.addEventListener('scroll', () => {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }, { passive: true });
    update();
})();
