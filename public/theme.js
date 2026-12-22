// Dimuat sebelum halaman digambar, supaya tidak ada kilatan terang saat mode gelap dipilih.
{
  const root = document.documentElement;
  const system = root.dataset.theme; // tema dari halaman yang membungkus demo, bila ada
  const ICONS = {
    auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    dark: '<path d="M20 14.2A8.3 8.3 0 0 1 9.8 4 8.3 8.3 0 1 0 20 14.2Z"/>',
  };
  const NAMES = { auto: 'otomatis, mengikuti perangkat', light: 'terang', dark: 'gelap' };
  const ORDER = ['auto', 'light', 'dark'];
  let theme = 'auto';
  try { theme = localStorage.getItem('nota-tema') ?? 'auto'; } catch { /* penyimpanan browser dimatikan */ }
  if (!ORDER.includes(theme)) theme = 'auto';

  const apply = () => {
    if (theme !== 'auto') root.dataset.theme = theme;
    else if (system) root.dataset.theme = system;
    else delete root.dataset.theme;
  };
  apply();

  addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    const draw = () => {
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[theme]}</svg>`;
      button.title = `Tampilan: ${NAMES[theme]}`;
      button.setAttribute('aria-label', `${button.title}. Klik untuk mengganti.`);
    };
    draw();
    button.onclick = () => {
      theme = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
      try { localStorage.setItem('nota-tema', theme); } catch { /* berlaku sampai halaman ditutup */ }
      apply();
      draw();
      dispatchEvent(new CustomEvent('nota-tema', { detail: button.title }));
    };
  });
}
