// Pengingat jatuh tempo lewat notifikasi perangkat (Web Push), hanya di versi umum.
const DAYS = [[7, '7 hari sebelumnya'], [3, '3 hari sebelumnya'], [1, 'Sehari sebelumnya'], [0, 'Hari jatuh tempo']];
const bytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const same = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);

export function createPengingat({ $, request, toast, openSheet, sheetTop, sheet, home }) {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const current = async () => (supported ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);

  // Dipanggil saat keluar, supaya perangkat ini tidak lagi menerima pengingat akun tersebut.
  async function forget(localOnly) {
    try {
      const sub = await current();
      if (!sub) return;
      if (!localOnly) await request('POST', 'pengingat/mati', { endpoint: sub.endpoint });
      await sub.unsubscribe();
    } catch { /* keluar tetap berjalan */ }
  }
  async function subscribe(key) {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Izin notifikasi belum diberikan. Buka pengaturan situs di browser, lalu izinkan Notifikasi.');
    const reg = await navigator.serviceWorker.ready, applicationServerKey = bytes(key);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, applicationServerKey)) { await sub.unsubscribe(); sub = null; } // sisa akun lain
    try { return sub ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }); } catch { throw new Error('Browser ini menolak notifikasi. Coba lewat Chrome, atau pasang aplikasinya dulu.'); }
  }
  async function open() {
    if (!supported) {
      const ios = /iphone|ipad/i.test(navigator.userAgent);
      openSheet(`${sheetTop('Pengingat jatuh tempo')}<div class="slab">${ios ? '<p>Di iPhone, pengingat hanya bisa muncul setelah aplikasinya dipasang:</p><ol class="steps"><li>Buka halaman ini di Safari.</li><li>Ketuk tombol Bagikan, lalu Tambah ke Layar Utama.</li><li>Buka Cek Tagihanmu dari layar utama, lalu nyalakan pengingat.</li></ol>' : '<p>Browser ini tidak mendukung notifikasi. Coba lewat Chrome, Edge, atau Firefox versi terbaru.</p>'}</div>`);
      return;
    }
    const set = await request('GET', 'pengingat');
    const sub = await current();
    const on = Boolean(sub && set.devices && Notification.permission === 'granted' && same(sub.options.applicationServerKey, bytes(set.key)));
    openSheet(`${sheetTop('Pengingat jatuh tempo')}<form class="slab" novalidate><p>${on ? 'Menyala di perangkat ini.' : 'Notifikasi muncul di perangkat ini walau aplikasinya ditutup.'}</p>
      <fieldset class="pilih"><legend>Ingatkan saya</legend>${DAYS.map(([d, t]) => `<label class="check"><input type="checkbox" name="day" value="${d}" ${set.days.includes(d) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      <label>Jam (WIB)<select id="r-hour">${Array.from({ length: 18 }, (_, i) => i + 5).map((h) => `<option value="${h}" ${h === set.hour ? 'selected' : ''}>${String(h).padStart(2, '0')}.00</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="r-amount" ${set.amount ? 'checked' : ''}><span>Tampilkan nominal di notifikasi</span></label>
      <p class="problem" role="alert" hidden></p><button class="main">${on ? 'Simpan' : 'Nyalakan pengingat'}</button>
      ${on ? '<button class="quiet" type="button" id="r-test">Kirim contoh sekarang</button><button class="link" type="button" id="r-off">Matikan di perangkat ini</button>' : ''}</form>`);
    const fail = (e) => { const p = $('.problem', sheet); if (p) { p.textContent = e.message; p.hidden = false; } else toast(e.message); };
    $('form', sheet).onsubmit = async (e) => {
      e.preventDefault();
      const button = $('.main', sheet);
      button.disabled = true;
      try {
        const days = [...sheet.querySelectorAll('[name=day]:checked')].map((x) => Number(x.value));
        if (!days.length) throw new Error('Pilih minimal satu waktu pengingat.');
        const { endpoint } = await subscribe(set.key);
        await request('POST', 'pengingat', { endpoint, days, hour: Number($('#r-hour').value), amount: $('#r-amount').checked });
        toast(on ? 'Pengingat disimpan' : 'Pengingat menyala');
        await home();
        if (on) sheet.close(); else await open();
      } catch (err) { fail(err); }
      button.disabled = false;
    };
    if (!on) return;
    $('#r-test').onclick = () => request('POST', 'pengingat/uji').then(() => toast('Contoh dikirim. Tunggu beberapa detik')).catch(fail);
    $('#r-off').onclick = async () => { await forget(); sheet.close(); toast('Pengingat dimatikan di perangkat ini'); await home(); };
  }
  const KEY = 'nota-pengingat-nanti';
  return {
    open, forget,
    dismissed: () => { try { return Date.now() - Number(localStorage.getItem(KEY)) < 14 * 86400e3; } catch { return false; } },
    dismiss: () => { try { localStorage.setItem(KEY, Date.now()); } catch { /* biarkan */ } },
  };
}
