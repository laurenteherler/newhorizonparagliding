/* ==========================================================================
   NEW HORIZON PARAGLIDING — SHARED APP LOGIC
   Tag-/Nachtmodus · Cal.com API v2 Buchungs-Modal · Wolken-Engine · Zoom · Galerie
   ========================================================================== */
(function () {
  'use strict';

  /* ========================================================================
     1. UHRZEITGESTEUERTER TAG-/NACHTMODUS (MIT PERSISTENZ ÜBER ALLE 3 SEITEN)
     ======================================================================== */
  const THEME_STORAGE_KEY = 'nh_theme_override';
  const sunTimesChiemgau = [
    [8.0, 16.8], [7.3, 17.5], [6.4, 18.3], [6.4, 20.1],
    [5.5, 20.8], [5.2, 21.3], [5.5, 21.1], [6.2, 20.3],
    [6.9, 19.3], [7.6, 18.2], [7.3, 16.5], [7.9, 16.3]
  ];

  function setTheme(theme, isAuto) {
    document.documentElement.setAttribute('data-theme', theme);
    const toggle = document.getElementById('themeToggle');
    if (toggle) {
      const prefix = isAuto ? 'Auto · ' : '';
      toggle.textContent = theme === 'light' ? `☀️ ${prefix}Tag` : `🌙 ${prefix}Nacht`;
    }
  }

  function applyInitialTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved, false);
        return;
      }
    } catch (_) {}

    const now = new Date();
    const [sunrise, sunset] = sunTimesChiemgau[now.getMonth()];
    const hourDecimal = now.getHours() + now.getMinutes() / 60;
    const isDaytime = hourDecimal >= sunrise && hourDecimal < sunset;
    setTheme(isDaytime ? 'light' : 'dark', true);
  }

  /* ========================================================================
     2. MOBILES MENÜ
     ======================================================================== */
  window.closeMobileMenu = function () {
    const drawer = document.getElementById('mobileDrawer');
    if (drawer) drawer.classList.remove('open');
  };

  /* ========================================================================
     3. FLUGPREISE (+40 € FOTO-/VIDEOPAKET)
     ======================================================================== */
  window.updateFlightPrices = function () {
    const gleitEl = document.getElementById('addonGleit');
    const thermikEl = document.getElementById('addonThermik');
    const priceGleit = document.getElementById('priceGleit');
    const priceThermik = document.getElementById('priceThermik');
    const gleit = 140 + (gleitEl && gleitEl.checked ? 40 : 0);
    const thermik = 180 + (thermikEl && thermikEl.checked ? 40 : 0);
    if (priceGleit) priceGleit.innerHTML = `${gleit} € <span>/ Person</span>`;
    if (priceThermik) priceThermik.innerHTML = `${thermik} € <span>/ Person</span>`;
  };

  /* ========================================================================
     4. EIGENER KALENDER + CAL.COM API v2 IM HINTERGRUND (3 WUNSCHTERMINE)
     ======================================================================== */
  const CAL_USERNAME = 'new-horizon-paragliding';
  const CAL_API_BASE = 'https://api.cal.com/v2';
  const CAL_TZ = 'Europe/Berlin';
  const monthNames = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];

  const CAL_EVENT_MAP = {
    'Gleitflug (140 €)': { slug: 'gleitflug', durationMin: 80 },
    'Gleitflug + Foto/Video (180 €)': { slug: 'gleitflug-mit-foto-und-videopaket', durationMin: 90 },
    'Thermikflug (180 €)': { slug: 'thermikflug', durationMin: 90 },
    'Thermikflug + Foto/Video (220 €)': { slug: 'thermikflug-mit-foto-und-videopaket', durationMin: 100 },
    'Gruppenflug (auf Anfrage)': { slug: 'thermikflug', durationMin: 90 },
    'Hike & Fly Tandem (ab 300 €)': { slug: 'hike-fly-tandem', durationMin: 180 }
  };

  let calDate = new Date();
  calDate.setDate(1);
  let focusedDateIso = null;
  let lastActiveSlug = null;
  let selectedSlots = [];
  const monthSlotsCache = {};
  let activeLoadToken = 0;

  function ensureBookingModal() {
    if (document.getElementById('bookingModal')) return;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal-backdrop" id="bookingModal" aria-hidden="true">
        <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <button type="button" class="modal-close" onclick="closeBookingModal()" aria-label="Schließen">×</button>
          <div class="section-kicker">Terminwunsch · 1 Haupttermin + bis zu 2 Alternativen</div>
          <h2 class="section-title" id="modalTitle" style="font-size: clamp(1.75rem, 3vw, 2.3rem); margin-bottom: 0.35rem;">Wähle deine <em>Wunschtermine</em></h2>
          <p style="color: var(--text-muted); font-size: 0.92rem;">
            Der <strong>zeitlich früheste gewählte Termin</strong> wird direkt im Kalender reserviert – bis zu <strong>2 spätere Alternativtermine</strong> vermerken wir in der Beschreibung für unseren Wettercheck.
          </p>

          <div class="modal-grid">
            <div>
              <div class="calendar-widget">
                <div class="cal-header">
                  <button type="button" class="cal-nav-btn" onclick="changeMonth(-1)" aria-label="Vorheriger Monat">‹</button>
                  <strong id="calMonthLabel">Monat Jahr</strong>
                  <button type="button" class="cal-nav-btn" onclick="changeMonth(1)" aria-label="Nächster Monat">›</button>
                </div>
                <div class="cal-live-status" id="calLiveStatus">
                  <span class="cal-live-dot loading" id="calLiveDot"></span>
                  <span id="calLiveText">Freie Termine werden live geladen…</span>
                </div>
                <div class="cal-weekdays">
                  <span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>
                </div>
                <div class="cal-days" id="calDays"></div>

                <div class="cal-slots-panel" id="calSlotsPanel">
                  <div class="cal-slots-title" id="calSlotsTitle">Tag anklicken, um freie Uhrzeiten zu sehen</div>
                  <div class="cal-slots-grid" id="calSlotsGrid"></div>
                </div>
              </div>

              <div class="selected-dates-box" id="selectedDatesBox">
                <span style="font-size: 0.82rem; color: var(--text-muted);">Noch kein Termin ausgewählt (1 Haupttermin + bis zu 2 Alternativen)</span>
              </div>
            </div>

            <form class="modal-form" id="modalBookingForm">
              <div>
                <label class="field-label" for="modalPackage">Flugpaket</label>
                <select id="modalPackage" onchange="onModalPackageChange()" required>
                  <option value="Gleitflug (140 €)">Gleitflug (140 €)</option>
                  <option value="Gleitflug + Foto/Video (180 €)">Gleitflug + Foto-/Videopaket (180 €)</option>
                  <option value="Thermikflug (180 €)">Thermikflug (180 €)</option>
                  <option value="Thermikflug + Foto/Video (220 €)">Thermikflug + Foto-/Videopaket (220 €)</option>
                  <option value="Gruppenflug (auf Anfrage)">Gruppenflug (auf Anfrage)</option>
                  <option value="Hike & Fly Tandem (ab 300 €)">Hike &amp; Fly Tandem (ab 300 €)</option>
                </select>
              </div>

              <input type="text" id="modalName" placeholder="Dein Name" required />
              <input type="email" id="modalEmail" placeholder="Deine E-Mail" required />
              <div>
                <label class="field-label" for="modalPersons">Anzahl Personen</label>
                <input type="number" id="modalPersons" min="1" max="12" value="1" placeholder="Anzahl Personen" />
              </div>
              <textarea rows="3" id="modalNote" placeholder="Nachricht (z. B. Wunschberg, Fragen, Handynummer…)"></textarea>

              <button type="submit" class="btn-primary" id="modalSubmitBtn">Wunschtermine verbindlich anfragen</button>
              <div class="form-status" id="modalStatus"></div>
            </form>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
  }

  function getActiveCalConfig() {
    const sel = document.getElementById('modalPackage');
    const val = sel ? sel.value : 'Thermikflug (180 €)';
    return CAL_EVENT_MAP[val] || CAL_EVENT_MAP['Thermikflug (180 €)'];
  }

  function getActiveCalSlug() { return getActiveCalConfig().slug; }

  function formatGermanDate(iso) {
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
  }

  function formatBerlinTime(utcIso) {
    try {
      return new Intl.DateTimeFormat('de-DE', {
        timeZone: CAL_TZ,
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(utcIso));
    } catch (_) {
      const dt = new Date(utcIso);
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    }
  }

  function setCalLiveStatus(text, isLoading) {
    const dot = document.getElementById('calLiveDot');
    const label = document.getElementById('calLiveText');
    if (dot) dot.classList.toggle('loading', Boolean(isLoading));
    if (label) label.textContent = text;
  }

  function getMonthKey(slug, year, month) {
    return `${slug}|${year}-${String(month + 1).padStart(2, '0')}`;
  }

  async function fetchMonthSlots(slug, year, month) {
    const key = getMonthKey(slug, year, month);
    if (monthSlotsCache[key]) return monthSlotsCache[key];

    const startDt = new Date(Date.UTC(year, month, 1, 0, 0, 0));
    const endDt = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59));
    const url = `${CAL_API_BASE}/slots?eventTypeSlug=${encodeURIComponent(slug)}&username=${encodeURIComponent(CAL_USERNAME)}&start=${encodeURIComponent(startDt.toISOString())}&end=${encodeURIComponent(endDt.toISOString())}&timeZone=${encodeURIComponent(CAL_TZ)}`;

    const res = await fetch(url, {
      headers: { 'cal-api-version': '2024-09-04' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const raw = json.data || {};
    const parsed = {};
    Object.keys(raw).forEach((dayIso) => {
      const list = Array.isArray(raw[dayIso]) ? raw[dayIso] : [];
      if (list.length > 0) {
        parsed[dayIso] = list.map((item) => ({
          dateIso: dayIso,
          start: item.start,
          timeLabel: formatBerlinTime(item.start)
        }));
      }
    });
    monthSlotsCache[key] = parsed;
    return parsed;
  }

  function renderSelectedChips() {
    const box = document.getElementById('selectedDatesBox');
    if (!box) return;
    if (selectedSlots.length === 0) {
      box.innerHTML = '<span style="font-size:0.82rem;color:var(--text-muted);">Noch kein Termin ausgewählt (1 Haupttermin + bis zu 2 Alternativen)</span>';
      return;
    }
    box.innerHTML = selectedSlots.map((slot, i) => {
      const label = i === 0 ? 'Haupttermin' : `Alternative ${i}`;
      const cls = i === 0 ? 'date-chip is-primary' : 'date-chip';
      return `<span class="${cls}">${label}: ${formatGermanDate(slot.dateIso)} · ${slot.timeLabel} <button type="button" onclick="removeSlot('${slot.start}')" aria-label="Termin entfernen">×</button></span>`;
    }).join('');
  }

  function renderTimeSlotsPanel(dayMap) {
    const titleEl = document.getElementById('calSlotsTitle');
    const gridEl = document.getElementById('calSlotsGrid');
    if (!titleEl || !gridEl) return;

    if (!focusedDateIso || !dayMap[focusedDateIso] || dayMap[focusedDateIso].length === 0) {
      titleEl.textContent = 'Tag im Kalender anklicken, um freie Uhrzeiten zu wählen';
      gridEl.innerHTML = '';
      return;
    }

    const slots = dayMap[focusedDateIso];
    titleEl.textContent = `Freie Uhrzeiten am ${formatGermanDate(focusedDateIso)} (${selectedSlots.length}/3 gewählt):`;
    gridEl.innerHTML = '';
    slots.forEach((slot) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSel = selectedSlots.some((s) => s.start === slot.start);
      btn.className = 'slot-time-btn' + (isSel ? ' selected' : '');
      btn.textContent = `${slot.timeLabel} Uhr`;
      btn.addEventListener('click', () => window.toggleSlot(slot));
      gridEl.appendChild(btn);
    });
  }

  window.toggleSlot = function (slot) {
    const exists = selectedSlots.some((s) => s.start === slot.start);
    if (exists) {
      selectedSlots = selectedSlots.filter((s) => s.start !== slot.start);
    } else if (selectedSlots.length < 3) {
      // Chronologisch sortieren: der zeitlich früheste Termin ist immer der Haupttermin (im Kalender geblockt)
      selectedSlots.push(slot);
      selectedSlots.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
    } else {
      const status = document.getElementById('modalStatus');
      if (status) {
        status.textContent = 'Es sind bereits 1 Haupttermin und 2 Alternativen gewählt – entferne zuerst einen Termin, um einen anderen zu wählen.';
        status.classList.add('is-error');
        status.style.display = 'block';
      }
      return;
    }
    const status = document.getElementById('modalStatus');
    if (status && status.classList.contains('is-error')) status.style.display = 'none';
    renderCalendar();
  };

  window.removeSlot = function (startIso) {
    selectedSlots = selectedSlots.filter((s) => s.start !== startIso);
    renderCalendar();
  };

  async function renderCalendar() {
    const calMonthLabel = document.getElementById('calMonthLabel');
    const calDaysEl = document.getElementById('calDays');
    if (!calMonthLabel || !calDaysEl) return;

    const year = calDate.getFullYear();
    const month = calDate.getMonth();
    const { slug, durationMin } = getActiveCalConfig();
    const token = ++activeLoadToken;

    calMonthLabel.textContent = `${monthNames[month]} ${year}`;
    setCalLiveStatus('Freie Termine werden live geladen…', true);

    let dayMap = {};
    try {
      dayMap = await fetchMonthSlots(slug, year, month);
      if (token !== activeLoadToken) return;
      const availCount = Object.keys(dayMap).length;
      const durText = durationMin >= 120 && durationMin % 60 === 0 ? `${durationMin / 60} Std.` : `${durationMin} Min.`;
      setCalLiveStatus(
        availCount > 0
          ? `${availCount} freie Tage im ${monthNames[month]} · Dauer ${durText}`
          : `Keine freien Termine im ${monthNames[month]} – wähle den nächsten Monat`,
        false
      );
    } catch (_) {
      if (token !== activeLoadToken) return;
      setCalLiveStatus('Live-Verfügbarkeit konnte nicht geladen werden – bitte später erneut versuchen.', false);
    }

    calDaysEl.innerHTML = '';
    const firstDay = new Date(year, month, 1).getDay();
    const offset = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < offset; i++) {
      calDaysEl.appendChild(document.createElement('div'));
    }

    const availableDaysInMonth = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(year, month, d);
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const hasSlots = Boolean(dayMap[iso] && dayMap[iso].length > 0);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';
      btn.textContent = d;

      if (cellDate < today || !hasSlots) {
        btn.disabled = true;
      } else {
        availableDaysInMonth.push(iso);
        btn.classList.add('has-slots');
        if (selectedSlots.some((s) => s.dateIso === iso)) btn.classList.add('selected');
        if (focusedDateIso === iso) btn.classList.add('focused');
        btn.addEventListener('click', () => {
          focusedDateIso = iso;
          renderCalendar();
        });
      }
      calDaysEl.appendChild(btn);
    }

    if ((!focusedDateIso || !dayMap[focusedDateIso]) && availableDaysInMonth.length > 0) {
      focusedDateIso = availableDaysInMonth[0];
      const buttons = calDaysEl.querySelectorAll('.cal-day.has-slots');
      if (buttons[0]) buttons[0].classList.add('focused');
    }

    renderTimeSlotsPanel(dayMap);
    renderSelectedChips();
  }

  window.changeMonth = function (delta) {
    calDate.setMonth(calDate.getMonth() + delta);
    focusedDateIso = null;
    renderCalendar();
  };

  window.onModalPackageChange = function () {
    const nextSlug = getActiveCalSlug();
    if (nextSlug !== lastActiveSlug) {
      selectedSlots = [];
      focusedDateIso = null;
      lastActiveSlug = nextSlug;
    }
    renderCalendar();
  };

  window.openBookingModal = function (basePkg, addonId) {
    ensureBookingModal();
    bindBookingModalEvents();
    const modal = document.getElementById('bookingModal');
    const select = document.getElementById('modalPackage');
    const addonEl = addonId ? document.getElementById(addonId) : null;
    const hasAddon = addonEl ? addonEl.checked : false;

    if (select) {
      if (basePkg && basePkg.startsWith('Gleitflug')) {
        select.value = hasAddon ? 'Gleitflug + Foto/Video (180 €)' : 'Gleitflug (140 €)';
      } else if (basePkg && basePkg.startsWith('Thermikflug')) {
        select.value = hasAddon ? 'Thermikflug + Foto/Video (220 €)' : 'Thermikflug (180 €)';
      } else if (basePkg && basePkg.startsWith('Hike')) {
        select.value = 'Hike & Fly Tandem (ab 300 €)';
      } else {
        select.value = 'Gruppenflug (auf Anfrage)';
      }
    }

    const nextSlug = getActiveCalSlug();
    if (lastActiveSlug && nextSlug !== lastActiveSlug) {
      selectedSlots = [];
      focusedDateIso = null;
    }
    lastActiveSlug = nextSlug;

    const status = document.getElementById('modalStatus');
    if (status) {
      status.style.display = 'none';
      status.classList.remove('is-error');
    }
    renderCalendar();
    if (modal) {
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    }
  };

  window.closeBookingModal = function () {
    const modal = document.getElementById('bookingModal');
    if (modal) {
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
  };

  let modalEventsBound = false;
  function bindBookingModalEvents() {
    if (modalEventsBound) return;
    const bookingModal = document.getElementById('bookingModal');
    const modalForm = document.getElementById('modalBookingForm');
    if (!bookingModal || !modalForm) return;
    modalEventsBound = true;

    bookingModal.addEventListener('click', (e) => {
      if (e.target === bookingModal) window.closeBookingModal();
    });

    modalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = document.getElementById('modalStatus');
      const submitBtn = document.getElementById('modalSubmitBtn');
      if (!status || !submitBtn) return;

      if (selectedSlots.length === 0) {
        status.textContent = 'Bitte wähle mindestens einen Wunschtermin (Tag & Uhrzeit) im Kalender aus – am besten bis zu 3 Termine.';
        status.classList.add('is-error');
        status.style.display = 'block';
        return;
      }

      const name = document.getElementById('modalName').value.trim();
      const email = document.getElementById('modalEmail').value.trim();
      const pkgLabel = document.getElementById('modalPackage').value;
      const persons = document.getElementById('modalPersons').value || '1';
      const note = document.getElementById('modalNote').value.trim();
      const slug = getActiveCalSlug();

      // Sicherstellen, dass immer der zeitlich früheste Termin als Haupttermin an Cal.com gesendet wird
      selectedSlots.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
      const primarySlot = selectedSlots[0];
      const altSlots = selectedSlots.slice(1);
      const primaryFormatted = `${formatGermanDate(primarySlot.dateIso)} (${primarySlot.timeLabel} Uhr)`;

      const notesLines = [
        `Haupttermin (im Kalender reserviert): ${primaryFormatted}`
      ];
      if (altSlots.length > 0) {
        altSlots.forEach((alt, idx) => {
          notesLines.push(`Alternativtermin ${idx + 1}: ${formatGermanDate(alt.dateIso)} (${alt.timeLabel} Uhr)`);
        });
      } else {
        notesLines.push('Alternativtermine: keine angegeben');
      }
      notesLines.push(`Flugpaket: ${pkgLabel}`);
      notesLines.push(`Personen: ${persons}`);
      if (note) notesLines.push(`Nachricht: ${note}`);

      const payload = {
        start: primarySlot.start,
        eventTypeSlug: slug,
        username: CAL_USERNAME,
        attendee: {
          name,
          email,
          timeZone: CAL_TZ,
          language: 'de'
        },
        bookingFieldsResponses: {
          notes: notesLines.join('\n')
        }
      };

      submitBtn.disabled = true;
      const origBtnText = submitBtn.textContent;
      submitBtn.textContent = 'Reservierung wird übertragen…';
      status.style.display = 'none';
      status.classList.remove('is-error');

      let ok = false;
      let errMsg = '';
      try {
        const res = await fetch(`${CAL_API_BASE}/bookings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'cal-api-version': '2024-08-13'
          },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          ok = true;
        } else {
          errMsg = `HTTP ${res.status}`;
          try {
            const errJson = await res.json();
            errMsg = (errJson.error && errJson.error.message) || errJson.message || errMsg;
          } catch (_) {}
        }
      } catch (_) {
        errMsg = 'Netzwerkfehler';
      }

      submitBtn.disabled = false;
      submitBtn.textContent = origBtnText;
      Object.keys(monthSlotsCache).forEach((k) => delete monthSlotsCache[k]);

      if (ok) {
        const altSummary = altSlots.length > 0
          ? ` (Alternativen vermerkt: ${altSlots.map((s) => `${formatGermanDate(s.dateIso)} ${s.timeLabel} Uhr`).join(', ')})`
          : '';
        status.textContent = `Vielen Dank, ${name}! Dein Haupttermin am ${primaryFormatted} wurde im Kalender reserviert${altSummary} – du erhältst eine Bestätigungsmail und ich melde mich vorab nach dem Wettercheck bei dir.`;
        status.classList.remove('is-error');
        status.style.display = 'block';
        selectedSlots = [];
        renderCalendar();
      } else {
        status.textContent = `Der Haupttermin konnte leider nicht reserviert werden (${errMsg}). Bitte wähle eine andere freie Uhrzeit oder versuche es kurz darauf erneut.`;
        status.classList.add('is-error');
        status.style.display = 'block';
        renderCalendar();
      }
    });
  }

  /* ========================================================================
     5. GUTSCHEIN-MODAL (ÖFFNET SICH ERST BEIM KLICK IN DER FLUGKACHEL)
     ======================================================================== */
  let voucherMode = 'flight';
  let voucherEventsBound = false;

  function ensureVoucherModal() {
    if (document.getElementById('voucherModal')) return;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal-backdrop" id="voucherModal" aria-hidden="true">
        <div class="modal-dialog voucher-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="voucherModalTitle">
          <button type="button" class="modal-close" onclick="closeVoucherModal()" aria-label="Schließen">×</button>
          <div class="section-kicker">Geschenkgutschein · Sofort als PDF</div>
          <h2 class="section-title" id="voucherModalTitle" style="font-size: clamp(1.75rem, 3vw, 2.3rem); margin-bottom: 0.35rem;">Freiheit <em>verschenken</em></h2>
          <p style="color: var(--text-muted); font-size: 0.92rem;">
            Gestalte deinen Tandemflug- oder Wertgutschein und lade ihn direkt als druckfertiges PDF herunter.
          </p>

          <div class="voucher-modal-grid">
            <div class="voucher-preview">
              <div class="voucher-top">
                <img src="logo-light.png" alt="New Horizon Paragliding" class="voucher-logo" />
                <span>Chiemgau · 3 Jahre gültig</span>
              </div>
              <h3 id="vPrevTitle">Thermikflug</h3>
              <div class="voucher-recipient">Für: <span id="vPrevName">Lieblingsmensch</span></div>
              <p id="vPrevMsg" class="voucher-msg-preview">
                Ein unvergesslicher Tandemflug über den Chiemgauer Alpen!
              </p>
              <div class="voucher-meta">
                <div>
                  <strong>Fluggebiet:</strong><br />Kampenwand · Hochfelln · Hochries
                </div>
                <div class="voucher-price-tag" id="vPrevPrice">180 €</div>
              </div>
            </div>

            <form class="voucher-form" id="voucherForm">
              <div class="voucher-mode-tabs">
                <button type="button" class="voucher-tab active" id="tabFlight" onclick="setVoucherMode('flight')">Kompletter Flug</button>
                <button type="button" class="voucher-tab" id="tabAmount" onclick="setVoucherMode('amount')">Individueller Betrag</button>
              </div>

              <div id="voucherFlightFields" style="display: grid; gap: 0.9rem;">
                <select id="vType" onchange="updateVoucherPreview()" aria-label="Flugpaket wählen">
                  <option value="Gleitflug|140">Gleitflug (ca. 10–15 Min.) – 140 €</option>
                  <option value="Thermikflug|180" selected>Thermikflug (ca. 20–30 Min.) – 180 €</option>
                  <option value="Hike & Fly Tandem|300">Hike &amp; Fly Tandem – ab 300 €</option>
                </select>
                <label class="addon-toggle" style="margin-bottom: 0;">
                  <span><input type="checkbox" id="vPhoto" onchange="updateVoucherPreview()" /> Foto- &amp; Videopaket dazubuchen</span>
                  <span class="addon-price">+40 €</span>
                </label>
              </div>

              <div id="voucherAmountFields" style="display: none; gap: 0.85rem;">
                <div class="quick-amounts">
                  <button type="button" class="quick-amt-btn" onclick="setCustomAmount(50)">50 €</button>
                  <button type="button" class="quick-amt-btn" onclick="setCustomAmount(100)">100 €</button>
                  <button type="button" class="quick-amt-btn" onclick="setCustomAmount(150)">150 €</button>
                  <button type="button" class="quick-amt-btn" onclick="setCustomAmount(200)">200 €</button>
                </div>
                <input type="number" id="vCustomAmount" min="25" max="1000" step="5" value="100" placeholder="Wunschbetrag in €" oninput="updateVoucherPreview()" aria-label="Wunschbetrag in Euro" />
              </div>

              <input type="text" id="vRecipient" placeholder="Name des Beschenkten" oninput="updateVoucherPreview()" required />
              <input type="text" id="vMessage" placeholder="Persönliche Grußbotschaft (optional)" oninput="updateVoucherPreview()" />
              <input type="email" id="vEmail" placeholder="Deine E-Mail für Rechnung &amp; Aktivierung" required />

              <button type="submit" class="btn-primary">Gutschein als PDF herunterladen</button>
              <div class="form-status" id="voucherStatus">Dein PDF-Gutschein wurde erstellt und heruntergeladen!</div>
            </form>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
  }

  function bindVoucherModalEvents() {
    if (voucherEventsBound) return;
    const modal = document.getElementById('voucherModal');
    const voucherForm = document.getElementById('voucherForm');
    if (!modal || !voucherForm) return;
    voucherEventsBound = true;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeVoucherModal();
    });

    voucherForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('PDF-Bibliothek wird noch geladen – bitte kurz warten und erneut klicken.');
        return;
      }
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5' });
      const data = getVoucherData();
      const code = 'NH-' + Math.floor(100000 + Math.random() * 900000);

      doc.setFillColor(13, 22, 38);
      doc.rect(0, 0, 210, 148, 'F');
      doc.setDrawColor(232, 150, 84);
      doc.setLineWidth(1.1);
      doc.rect(10, 10, 190, 128);
      doc.setDrawColor(59, 130, 246);
      doc.setLineWidth(0.35);
      doc.rect(13, 13, 184, 122);

      doc.setTextColor(245, 186, 125);
      doc.setFontSize(10.5);
      doc.text('NEW HORIZON PARAGLIDING  |  CHIEMGAUER ALPEN', 20, 26);
      doc.setTextColor(250, 246, 240);
      doc.setFontSize(28);
      doc.text('FLUGGUTSCHEIN', 20, 44);
      doc.setTextColor(232, 150, 84);
      doc.setFontSize(18);
      doc.text(data.title, 20, 56);
      doc.setTextColor(245, 240, 232);
      doc.setFontSize(14);
      doc.text(`Für: ${data.recipient}`, 20, 74);
      doc.setTextColor(203, 213, 225);
      doc.setFontSize(11);
      doc.text(doc.splitTextToSize(data.message, 170), 20, 86);
      doc.setDrawColor(245, 186, 125);
      doc.setLineWidth(0.25);
      doc.line(20, 110, 190, 110);
      doc.setFontSize(10);
      doc.setTextColor(220, 228, 238);
      doc.text('Fluggebiete: Kampenwand · Hochfelln · Hochries', 20, 120);
      doc.text(`Gutschein-Code: ${code}  |  Wert: ${data.total} EUR  |  3 Jahre gültig`, 20, 128);

      doc.save(`Gutschein-New-Horizon-${data.recipient.replace(/\s+/g, '-')}.pdf`);
      const statusEl = document.getElementById('voucherStatus');
      if (statusEl) statusEl.style.display = 'block';
    });
  }

  window.openVoucherModal = function (preset, addonId) {
    ensureVoucherModal();
    bindVoucherModalEvents();
    const modal = document.getElementById('voucherModal');
    const vType = document.getElementById('vType');
    const vPhoto = document.getElementById('vPhoto');
    const statusEl = document.getElementById('voucherStatus');
    const addonEl = addonId ? document.getElementById(addonId) : null;

    if (statusEl) statusEl.style.display = 'none';

    if (preset === 'amount') {
      window.setVoucherMode('amount');
    } else {
      if (vType && preset) vType.value = preset;
      if (vPhoto) vPhoto.checked = Boolean(addonEl && addonEl.checked);
      window.setVoucherMode('flight');
    }

    if (modal) {
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    }
  };

  window.closeVoucherModal = function () {
    const modal = document.getElementById('voucherModal');
    if (modal) {
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
  };

  window.setVoucherMode = function (mode) {
    voucherMode = mode;
    const tabF = document.getElementById('tabFlight');
    const tabA = document.getElementById('tabAmount');
    const fieldsF = document.getElementById('voucherFlightFields');
    const fieldsA = document.getElementById('voucherAmountFields');
    if (tabF) tabF.classList.toggle('active', mode === 'flight');
    if (tabA) tabA.classList.toggle('active', mode === 'amount');
    if (fieldsF) fieldsF.style.display = mode === 'flight' ? 'grid' : 'none';
    if (fieldsA) fieldsA.style.display = mode === 'amount' ? 'grid' : 'none';
    window.updateVoucherPreview();
  };

  window.setCustomAmount = function (val) {
    const el = document.getElementById('vCustomAmount');
    if (el) el.value = val;
    window.updateVoucherPreview();
  };

  function getVoucherData() {
    const recipient = (document.getElementById('vRecipient')?.value || '').trim() || 'Lieblingsmensch';
    const message = (document.getElementById('vMessage')?.value || '').trim() || 'Ein unvergesslicher Tandemflug über den Chiemgauer Alpen!';
    if (voucherMode === 'flight') {
      const [title, base] = (document.getElementById('vType')?.value || 'Thermikflug|180').split('|');
      const photo = Boolean(document.getElementById('vPhoto')?.checked);
      return {
        title: photo ? `${title} + Foto/Video` : title,
        total: parseInt(base, 10) + (photo ? 40 : 0),
        recipient,
        message
      };
    }
    const amt = Math.max(25, parseInt(document.getElementById('vCustomAmount')?.value || '100', 10));
    return { title: 'Wertgutschein', total: amt, recipient, message };
  }

  window.updateVoucherPreview = function () {
    const titleEl = document.getElementById('vPrevTitle');
    if (!titleEl) return;
    const data = getVoucherData();
    titleEl.textContent = data.title;
    document.getElementById('vPrevName').textContent = data.recipient;
    document.getElementById('vPrevMsg').textContent = data.message;
    document.getElementById('vPrevPrice').textContent = `${data.total} €`;
  };

  /* ========================================================================
     6. SANFT BEWEGTE WOLKEN & HARMONISCHE SUNDOWNER-LICHTEFFEKTE (CANVAS)
     ======================================================================== */
  function createCloudSprite(seed, variant) {
    const w = 680;
    const h = 290;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const c = off.getContext('2d');

    let s = seed * 9301 + 49297;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    const puffs = variant === 'cirrus' ? 16 : 22;
    const centers = [];
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1);
      const arch = Math.sin(t * Math.PI);
      centers.push({
        cx: w * (0.21 + t * 0.58 + (rand() - 0.5) * 0.08),
        cy: h * (0.54 - arch * (variant === 'cirrus' ? 0.08 : 0.15) + (rand() - 0.5) * 0.09),
        rx: (variant === 'cirrus' ? 60 : 54) + rand() * (variant === 'cirrus' ? 72 : 58) * (0.55 + arch * 0.6)
      });
    }

    centers.forEach((p) => {
      const ry = p.rx * (variant === 'cirrus' ? 0.26 : 0.42);
      c.save();
      c.translate(p.cx - p.rx * 0.06, p.cy + ry * 0.12);
      c.scale(1, ry / p.rx);
      const belly = c.createRadialGradient(0, 0, p.rx * 0.06, 0, 0, p.rx);
      belly.addColorStop(0, variant === 'cirrus' ? 'rgba(176, 152, 178, 0.13)' : 'rgba(162, 136, 168, 0.2)');
      belly.addColorStop(0.55, 'rgba(184, 152, 172, 0.08)');
      belly.addColorStop(1, 'rgba(184, 152, 172, 0)');
      c.fillStyle = belly;
      c.beginPath();
      c.arc(0, 0, p.rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    });

    centers.forEach((p) => {
      const ry = p.rx * (variant === 'cirrus' ? 0.27 : 0.42);
      c.save();
      c.translate(p.cx + p.rx * 0.07, p.cy - ry * 0.08);
      c.scale(1, ry / p.rx);
      const grad = c.createRadialGradient(p.rx * 0.14, -p.rx * 0.1, p.rx * 0.03, 0, 0, p.rx);
      if (variant === 'gold') {
        grad.addColorStop(0, 'rgba(255, 232, 192, 0.36)');
        grad.addColorStop(0.45, 'rgba(250, 182, 126, 0.2)');
        grad.addColorStop(0.78, 'rgba(224, 162, 168, 0.06)');
        grad.addColorStop(1, 'rgba(208, 152, 168, 0)');
      } else if (variant === 'cirrus') {
        grad.addColorStop(0, 'rgba(255, 240, 218, 0.28)');
        grad.addColorStop(0.52, 'rgba(244, 198, 176, 0.13)');
        grad.addColorStop(1, 'rgba(196, 176, 208, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 226, 186, 0.32)');
        grad.addColorStop(0.5, 'rgba(244, 174, 138, 0.16)');
        grad.addColorStop(1, 'rgba(186, 158, 198, 0)');
      }
      c.fillStyle = grad;
      c.beginPath();
      c.arc(0, 0, p.rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    });

    c.save();
    c.globalCompositeOperation = 'destination-in';
    c.translate(w * 0.5, h * 0.5);
    c.scale(1, h / w);
    const feather = c.createRadialGradient(0, 0, w * 0.16, 0, 0, w * 0.47);
    feather.addColorStop(0, 'rgba(255,255,255,1)');
    feather.addColorStop(0.68, 'rgba(255,255,255,0.86)');
    feather.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = feather;
    c.beginPath();
    c.arc(0, 0, w * 0.5, 0, Math.PI * 2);
    c.fill();
    c.restore();

    return off;
  }

  class SundownerAtmosphere {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.active = true;
      this.zoomFactor = 1;
      this.intensity = options.intensity || 1;
      this.cloudsOnly = Boolean(options.cloudsOnly);
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.sprites = [
        createCloudSprite(11, 'gold'),
        createCloudSprite(27, 'cirrus'),
        createCloudSprite(43, 'soft'),
        createCloudSprite(71, 'gold'),
        createCloudSprite(89, 'cirrus')
      ];

      this.clouds = this.cloudsOnly
        ? [
            // Feine, natürliche Schleier- und Cirruswolken im oberen Abendhimmel (lässt Sonne, Gleitschirm & Licht komplett unverfälscht)
            { x: 0.06, y: 0.08, scale: 1.22, speed: 0.014, alpha: 0.62, sprite: 1, driftAmp: 4, phase: 0.2 },
            { x: 0.36, y: 0.06, scale: 1.34, speed: 0.010, alpha: 0.56, sprite: 4, driftAmp: 3, phase: 1.7 },
            { x: 0.70, y: 0.10, scale: 1.28, speed: 0.016, alpha: 0.66, sprite: 1, driftAmp: 5, phase: 2.8 },
            { x: 0.19, y: 0.16, scale: 1.08, speed: 0.020, alpha: 0.58, sprite: 4, driftAmp: 5, phase: 0.9 },
            { x: 0.54, y: 0.15, scale: 1.20, speed: 0.015, alpha: 0.64, sprite: 0, driftAmp: 4, phase: 3.4 },
            { x: 0.88, y: 0.18, scale: 1.32, speed: 0.021, alpha: 0.62, sprite: 1, driftAmp: 4, phase: 4.5 },
            { x: 0.28, y: 0.24, scale: 1.12, speed: 0.023, alpha: 0.54, sprite: 2, driftAmp: 4, phase: 2.1 },
            { x: 0.66, y: 0.25, scale: 1.24, speed: 0.018, alpha: 0.60, sprite: 0, driftAmp: 3, phase: 5.1 },
            { x: -0.16, y: 0.21, scale: 1.18, speed: 0.017, alpha: 0.56, sprite: 4, driftAmp: 4, phase: 1.2 }
          ]
        : [
            { x: 0.08, y: 0.09, scale: 1.08, speed: 0.013, alpha: 0.78, sprite: 1, driftAmp: 5, phase: 0.2 },
            { x: 0.38, y: 0.07, scale: 1.26, speed: 0.010, alpha: 0.72, sprite: 4, driftAmp: 4, phase: 1.6 },
            { x: 0.72, y: 0.11, scale: 1.18, speed: 0.015, alpha: 0.85, sprite: 0, driftAmp: 6, phase: 2.9 },
            { x: 0.18, y: 0.17, scale: 0.96, speed: 0.018, alpha: 0.74, sprite: 2, driftAmp: 6, phase: 0.9 },
            { x: 0.52, y: 0.15, scale: 1.12, speed: 0.014, alpha: 0.76, sprite: 3, driftAmp: 5, phase: 3.4 },
            { x: 0.88, y: 0.19, scale: 1.30, speed: 0.019, alpha: 0.88, sprite: 0, driftAmp: 5, phase: 4.5 },
            { x: 0.31, y: 0.24, scale: 1.04, speed: 0.021, alpha: 0.70, sprite: 2, driftAmp: 4, phase: 2.1 },
            { x: 0.67, y: 0.26, scale: 1.20, speed: 0.017, alpha: 0.82, sprite: 3, driftAmp: 4, phase: 5.2 },
            { x: 0.96, y: 0.28, scale: 0.98, speed: 0.015, alpha: 0.66, sprite: 1, driftAmp: 3, phase: 3.9 },
            { x: -0.14, y: 0.22, scale: 1.14, speed: 0.016, alpha: 0.74, sprite: 4, driftAmp: 5, phase: 1.1 }
          ];

      this.motes = Array.from({ length: 20 }, (_, i) => ({
        x: ((i * 73) % 100) / 100,
        y: 0.14 + ((i * 37) % 58) / 100,
        r: 1.0 + (i % 3) * 0.75,
        vx: 0.004 + (i % 4) * 0.0022,
        vy: -0.0018 - (i % 3) * 0.001,
        phase: i * 0.95
      }));

      this.lastTime = performance.now();
      this.resize();
      window.addEventListener('resize', () => this.resize());

      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
          this.active = entries[0].isIntersecting;
        }, { threshold: 0.01 });
        io.observe(this.canvas);
      }

      if (!this.reducedMotion) {
        this.loop = this.loop.bind(this);
        requestAnimationFrame(this.loop);
      } else {
        this.render(0, 0);
      }
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const rect = this.canvas.getBoundingClientRect();
      this.w = Math.max(rect.width, 320);
      this.h = Math.max(rect.height, 220);
      this.canvas.width = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setZoomFactor(z) { this.zoomFactor = z; }

    loop(now) {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      if (this.active) this.render(now / 1000, dt);
      requestAnimationFrame(this.loop);
    }

    render(t, dt) {
      const ctx = this.ctx;
      const w = this.w;
      const h = this.h;
      ctx.clearRect(0, 0, w, h);

      const sunX = w * (this.cloudsOnly ? 0.71 : 0.92);
      const sunY = h * (this.cloudsOnly ? 0.38 : 0.46);
      const rayPulse = 0.86 + 0.14 * Math.sin(t * 0.42);
      const zoomBoost = 1 + (this.zoomFactor - 1) * 0.16;

      if (!this.cloudsOnly) {
        ctx.save();
        const rays = [
          { angle: -2.62, spread: 0.16, len: 1.15, a: 0.09 },
          { angle: -2.84, spread: 0.12, len: 1.05, a: 0.11 },
          { angle: -3.02, spread: 0.18, len: 1.2,  a: 0.085 },
          { angle: -2.42, spread: 0.14, len: 0.92, a: 0.07 }
        ];

        rays.forEach((ray, idx) => {
          const sway = Math.sin(t * (0.24 + idx * 0.05) + idx * 1.4) * 0.032;
          const ang = ray.angle + sway;
          const length = Math.max(w, h) * ray.len;
          const x1 = sunX + Math.cos(ang - ray.spread) * length;
          const y1 = sunY + Math.sin(ang - ray.spread) * length;
          const x2 = sunX + Math.cos(ang + ray.spread) * length;
          const y2 = sunY + Math.sin(ang + ray.spread) * length;

          const grad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, length * 0.85);
          const alpha = ray.a * rayPulse * this.intensity * zoomBoost;
          grad.addColorStop(0, `rgba(255, 202, 134, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.42, `rgba(246, 158, 104, ${(alpha * 0.5).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(246, 158, 104, 0)');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(sunX, sunY);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.closePath();
          ctx.fill();
        });
        ctx.restore();
      }

      const cloudZoomScale = 1 + Math.min(this.zoomFactor - 1, 2.5) * 0.18;
      const sunCenterNorm = this.cloudsOnly ? 0.71 : 0.78;
      this.clouds.forEach((cl) => {
        cl.x += cl.speed * dt;
        if (cl.x > 1.34) cl.x = -0.34;

        const sprite = this.sprites[cl.sprite];
        const cw = Math.max(w * 0.36, 300) * cl.scale * cloudZoomScale;
        const ch = cw * (sprite.height / sprite.width);
        const px = cl.x * w - cw * 0.5;
        const py = cl.y * h + Math.sin(t * 0.35 + cl.phase) * cl.driftAmp - ch * 0.5;

        const sunProximity = 0.84 + 0.24 * Math.max(0, 1 - Math.abs(cl.x - sunCenterNorm));
        ctx.save();
        ctx.globalAlpha = Math.min(0.88, cl.alpha * sunProximity * this.intensity);
        ctx.drawImage(sprite, px, py, cw, ch);
        ctx.restore();
      });

      if (!this.cloudsOnly) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const glowRadius = Math.max(w, h) * 0.44;
        const horizonGlow = ctx.createRadialGradient(w * 0.88, h * 0.36, 0, w * 0.88, h * 0.36, glowRadius);
        const hAlpha = (0.11 + 0.04 * Math.sin(t * 0.55)) * this.intensity;
        horizonGlow.addColorStop(0, `rgba(255, 204, 142, ${hAlpha.toFixed(3)})`);
        horizonGlow.addColorStop(0.5, `rgba(240, 148, 96, ${(hAlpha * 0.34).toFixed(3)})`);
        horizonGlow.addColorStop(1, 'rgba(240, 148, 96, 0)');
        ctx.fillStyle = horizonGlow;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        this.motes.forEach((m) => {
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (m.x > 1.05) m.x = -0.05;
          if (m.y < 0.05) m.y = 0.72;

          const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.15 + m.phase));
          const mx = m.x * w;
          const my = m.y * h;
          const rad = m.r * (1.8 + 0.6 * twinkle);
          const mg = ctx.createRadialGradient(mx, my, 0, mx, my, rad * 3);
          mg.addColorStop(0, `rgba(255, 224, 174, ${(0.42 * twinkle * this.intensity).toFixed(3)})`);
          mg.addColorStop(1, 'rgba(255, 200, 132, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(mx, my, rad * 3, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
  }

  /* ========================================================================
     7. ABLAUF-ZOOM HELPER & GALERIE LIGHTBOX
     ======================================================================== */
  function smoothstep(edge0, edge1, x) {
    const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
  }

  window.jumpToAblaufStep = function (stepIndex) {
    const track = document.getElementById('ablaufTrack');
    if (!track) return;
    const targets = [0.02, 0.38, 0.67, 0.96];
    const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
    const trackTop = track.getBoundingClientRect().top + window.scrollY;
    const targetY = trackTop + scrollable * targets[stepIndex];
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };

  function initGallery() {
    const grid = document.getElementById('galleryGrid');
    if (!grid) return;

    const filterButtons = document.querySelectorAll('.filter-pill');
    const countLabel = document.getElementById('galleryCount');
    const lightbox = document.getElementById('galleryLightbox');
    const lbImg = document.getElementById('lightboxImg');
    const lbTitle = document.getElementById('lightboxTitle');
    const lbSub = document.getElementById('lightboxSub');
    const lbCounter = document.getElementById('lightboxCounter');
    const lbPrev = document.getElementById('lightboxPrev');
    const lbNext = document.getElementById('lightboxNext');
    const lbClose = document.getElementById('lightboxClose');

    const getCards = () => Array.from(grid.querySelectorAll('.gallery-card'));
    const getVisibleCards = () => getCards().filter((c) => !c.classList.contains('is-hidden'));
    let activeIdx = 0;

    function updateCount() {
      const visible = getVisibleCards().length;
      if (countLabel) {
        countLabel.textContent = `${visible} Highlight${visible === 1 ? '' : 's'}`;
      }
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.filter || 'alle';
        filterButtons.forEach((b) => b.classList.toggle('active', b === btn));
        getCards().forEach((card) => {
          const cats = (card.dataset.category || '').toLowerCase().split(/\s+/);
          const match = cat === 'alle' || cats.includes(cat);
          card.classList.toggle('is-hidden', !match);
        });
        updateCount();
      });
    });

    function showLightboxAt(idx) {
      const visible = getVisibleCards();
      if (!lightbox || visible.length === 0) return;
      activeIdx = (idx + visible.length) % visible.length;
      const card = visible[activeIdx];
      const img = card.querySelector('img');
      const title = card.querySelector('figcaption')?.textContent || '';
      const sub = card.querySelector('.gallery-card-sub')?.textContent || card.querySelector('.gallery-card-tag')?.textContent || '';
      if (lbImg && img) {
        lbImg.src = img.currentSrc || img.src;
        lbImg.alt = img.alt || title;
      }
      if (lbTitle) lbTitle.textContent = title;
      if (lbSub) lbSub.textContent = sub;
      if (lbCounter) lbCounter.textContent = `${activeIdx + 1} / ${visible.length}`;
      lightbox.classList.add('open');
      lightbox.setAttribute('aria-hidden', 'false');
    }

    function closeLightbox() {
      if (!lightbox) return;
      lightbox.classList.remove('open');
      lightbox.setAttribute('aria-hidden', 'true');
    }

    getCards().forEach((card) => {
      card.addEventListener('click', () => {
        const visible = getVisibleCards();
        const idx = visible.indexOf(card);
        if (idx >= 0) showLightboxAt(idx);
      });
    });

    if (lbPrev) lbPrev.addEventListener('click', (e) => { e.stopPropagation(); showLightboxAt(activeIdx - 1); });
    if (lbNext) lbNext.addEventListener('click', (e) => { e.stopPropagation(); showLightboxAt(activeIdx + 1); });
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    if (lightbox) {
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) closeLightbox();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (!lightbox || !lightbox.classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') showLightboxAt(activeIdx - 1);
      if (e.key === 'ArrowRight') showLightboxAt(activeIdx + 1);
    });

    updateCount();
  }

  /* ========================================================================
     8. INITIALISIERUNG
     ======================================================================== */
  document.documentElement.classList.add('js-ready');

  function initNewHorizonApp() {
    if (window.__nhInitialized) return;
    window.__nhInitialized = true;

    applyInitialTheme();

    const themeToggle = document.getElementById('themeToggle');
    if (themeToggle) {
      themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'light' ? 'dark' : 'light';
        try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch (_) {}
        setTheme(next, false);
      });
    }

    const menuBtn = document.getElementById('menuBtn');
    const mobileDrawer = document.getElementById('mobileDrawer');
    if (menuBtn && mobileDrawer) {
      menuBtn.addEventListener('click', () => mobileDrawer.classList.toggle('open'));
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        window.closeBookingModal();
        window.closeVoucherModal();
      }
    });

    // FAQ Akkordeon
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach((item) => {
      const btn = item.querySelector('.faq-trigger');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        faqItems.forEach((other) => {
          other.classList.remove('open');
          const otherBtn = other.querySelector('.faq-trigger');
          if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
        });
        if (!isOpen) {
          item.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });

    // Galerie & Lightbox
    initGallery();

    // Sanfte Scroll-Reveals
    const reveals = document.querySelectorAll('.reveal');
    function revealVisibleNow() {
      const vh = window.innerHeight || 900;
      reveals.forEach((el) => {
        if (el.classList.contains('is-visible')) return;
        const r = el.getBoundingClientRect();
        if (r.top < vh + 140) el.classList.add('is-visible');
      });
    }
    revealVisibleNow();
    document.documentElement.classList.add('js-anim');
    if ('IntersectionObserver' in window) {
      const revealIo = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealIo.unobserve(entry.target);
          }
        });
      }, { threshold: 0.04, rootMargin: '120px 0px' });
      reveals.forEach((el) => revealIo.observe(el));
    } else {
      reveals.forEach((el) => el.classList.add('is-visible'));
    }
    window.addEventListener('scroll', revealVisibleNow, { passive: true });
    window.addEventListener('hashchange', () => setTimeout(revealVisibleNow, 150));

    // Wolken- & Sundowner-Licht-Engine
    const heroCanvas = document.getElementById('heroAtmosphere');
    const ablaufCanvas = document.getElementById('ablaufAtmosphere');
    const subpageCanvas = document.getElementById('subpageAtmosphere');
    if (heroCanvas) new SundownerAtmosphere(heroCanvas, { intensity: 0.92, cloudsOnly: true });
    if (subpageCanvas) new SundownerAtmosphere(subpageCanvas, { intensity: 0.7, cloudsOnly: true });
    const ablaufAtmo = ablaufCanvas ? new SundownerAtmosphere(ablaufCanvas, { intensity: 0.92 }) : null;

    // Dezente Maus-Parallaxe im Hero
    const heroSection = document.getElementById('hero');
    const heroMedia = document.getElementById('heroMedia');
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (heroSection && heroMedia && !prefersReduced) {
      heroSection.addEventListener('mousemove', (e) => {
        const rect = heroSection.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        heroMedia.style.transform = `translate3d(${(-nx * 14).toFixed(1)}px, ${(-ny * 10).toFixed(1)}px, 0)`;
      }, { passive: true });
      heroSection.addEventListener('mouseleave', () => {
        heroMedia.style.transform = 'translate3d(0, 0, 0)';
      });
    }

    // Scroll-Controller: Navbar + Hero-Logo-Morph in die Kopfzeile + 5-stufiger QHD-Zoom
    const navbar = document.getElementById('navbar');
    const navBrand = navbar ? navbar.querySelector('.brand') : null;
    const heroLogoSlot = document.getElementById('heroLogoSlot');
    const heroLogoStage = document.getElementById('heroLogoStage');
    const hasHeroMorph = Boolean(navbar && navBrand && heroLogoSlot && heroLogoStage);
    if (hasHeroMorph) {
      document.documentElement.classList.add('has-hero-morph');
    }

    function updateHeroLogoMorph() {
      if (!hasHeroMorph) return;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const slotRect = heroLogoSlot.getBoundingClientRect();
      const slotDocTop = slotRect.top + scrollY;
      const brandRect = navBrand.getBoundingClientRect();

      const startW = Math.max(slotRect.width, 1);
      const fallbackH = window.innerWidth <= 768 ? 36 : 46;
      const targetW = brandRect.width >= 20 ? brandRect.width : fallbackH * (1200 / 502);
      const targetTop = brandRect.height >= 10 ? brandRect.top : (window.innerWidth <= 768 ? 12 : 14);
      const dockDist = Math.max(150, slotDocTop - targetTop);
      const rawT = Math.min(Math.max(scrollY / dockDist, 0), 1);
      const easeT = smoothstep(0, 1, rawT);

      heroLogoStage.style.width = `${startW.toFixed(1)}px`;

      if (rawT >= 1) {
        heroLogoStage.style.opacity = '0';
        heroLogoStage.style.visibility = 'hidden';
        heroLogoStage.style.pointerEvents = 'none';
        navBrand.style.opacity = '1';
        navBrand.style.pointerEvents = 'auto';
        return;
      }

      const naturalY = slotDocTop - scrollY;
      const easedY = lerp(slotDocTop, targetTop, easeT);
      const curY = lerp(naturalY, easedY, 0.32);
      const curX = lerp(slotRect.left, brandRect.left, easeT);
      const curScale = lerp(1, targetW / startW, easeT);

      const handoff = smoothstep(0.86, 1.0, rawT);
      heroLogoStage.style.visibility = 'visible';
      heroLogoStage.style.opacity = (1 - handoff).toFixed(3);
      heroLogoStage.style.pointerEvents = handoff > 0.5 ? 'none' : 'auto';
      heroLogoStage.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0) scale(${curScale.toFixed(4)})`;

      navBrand.style.opacity = handoff.toFixed(3);
      navBrand.style.pointerEvents = handoff > 0.5 ? 'auto' : 'none';
    }

    const ablaufTrack = document.getElementById('ablaufTrack');
    const zoomStage = document.getElementById('zoomStage');
    const zoomLayers = [
      document.getElementById('zoomLayer0'),
      document.getElementById('zoomLayer1'),
      document.getElementById('zoomLayer2'),
      document.getElementById('zoomLayer3'),
      document.getElementById('zoomLayer4')
    ];
    const stepCards = document.querySelectorAll('#ablauf .step-card');
    const navBtns = document.querySelectorAll('.ablauf-nav-btn');

    const IMG_NAT_W = 2560;
    const IMG_NAT_H = 1440;
    const STAGE_SPECS = [
      { u: 0.5755, v: 0.1971, nextScale: 1.74 },
      { u: 0.6265, v: 0.1561, nextScale: 1.78 },
      { u: 0.5707, v: 0.1700, nextScale: 1.88 },
      { u: 0.6034, v: 0.2553, nextScale: 1.90 },
      { u: 0.6436, v: 0.4153, nextScale: 1.08 }
    ];

    function projectAnchor(spec, cw, ch, isMobile) {
      const posX = isMobile ? 0.60 : 0.5;
      const posY = isMobile ? 0.42 : 0.5;
      const coverScale = Math.max(cw / IMG_NAT_W, ch / IMG_NAT_H);
      const renderW = IMG_NAT_W * coverScale;
      const renderH = IMG_NAT_H * coverScale;
      const offsetX = (cw - renderW) * posX;
      const offsetY = (ch - renderH) * posY;
      return {
        gx: offsetX + spec.u * renderW,
        gy: offsetY + spec.v * renderH
      };
    }

    function applyCrispLayer(el, originX, originY, screenTargetX, screenTargetY, scale, opacity, cw, ch) {
      if (!el) return;
      if (opacity <= 0.002) {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        return;
      }
      el.style.visibility = 'visible';
      el.style.opacity = opacity.toFixed(4);
      const tx = screenTargetX - originX;
      const ty = screenTargetY - originY;
      const minSX = tx >= 0 ? 1 + tx / Math.max(originX, 1) : 1 - tx / Math.max(cw - originX, 1);
      const minSY = ty >= 0 ? 1 + ty / Math.max(originY, 1) : 1 - ty / Math.max(ch - originY, 1);
      const safeScale = Math.max(scale, minSX * 1.004, minSY * 1.004);
      el.style.transformOrigin = `${originX.toFixed(1)}px ${originY.toFixed(1)}px`;
      el.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${safeScale.toFixed(4)})`;
    }

    function lerp(a, b, t) { return a + (b - a) * t; }

    function mapProgressToZoomStage(p) {
      if (p <= 0.38) {
        const u = p / 0.38;
        const eased = 0.25 * u + 0.75 * smoothstep(0.04, 0.96, u);
        return eased * 2.0;
      }
      if (p <= 0.67) {
        const u = (p - 0.38) / (0.67 - 0.38);
        const eased = 0.22 * u + 0.78 * smoothstep(0.06, 0.94, u);
        return 2.0 + eased * 1.0;
      }
      const u = Math.min((p - 0.67) / (0.96 - 0.67), 1);
      const eased = 0.22 * u + 0.78 * smoothstep(0.06, 0.94, u);
      const extra = p > 0.96 ? ((p - 0.96) / 0.04) * 0.08 : 0;
      return 3.0 + eased * 1.0 + extra;
    }

    let targetProgress = 0;
    let currentProgress = 0;
    let animFrameId = null;

    function renderZoomAtProgress(p) {
      if (!zoomStage) return;
      const cw = zoomStage.clientWidth || window.innerWidth;
      const ch = zoomStage.clientHeight || window.innerHeight;
      const isMobile = window.innerWidth <= 768;

      if (isMobile) {
        zoomLayers.forEach((el) => {
          if (!el) return;
          el.style.transform = '';
          el.style.transformOrigin = '';
          el.style.opacity = '';
          el.style.visibility = '';
        });
        if (ablaufAtmo) ablaufAtmo.setZoomFactor(1);
        stepCards.forEach((card) => card.classList.add('is-active'));
        return;
      }

      const anchors = STAGE_SPECS.map((sp) => projectAnchor(sp, cw, ch, false));
      const z = mapProgressToZoomStage(p);
      const segIdx = Math.min(Math.floor(z), 3);
      const frac = z - segIdx;

      for (let i = 0; i < zoomLayers.length; i++) {
        if (i !== segIdx && i !== segIdx + 1) {
          applyCrispLayer(zoomLayers[i], 0, 0, 0, 0, 1, 0, cw, ch);
        }
      }

      if (z <= 4.0) {
        const a0 = anchors[segIdx];
        const a1 = anchors[segIdx + 1];
        const panEase = smoothstep(0.0, 1.0, frac);
        const curX = lerp(a0.gx, a1.gx, panEase);
        const curY = lerp(a0.gy, a1.gy, panEase);
        const ratio = STAGE_SPECS[segIdx].nextScale;
        const outScale = Math.pow(ratio, frac);
        const inAlpha = smoothstep(0.24, 0.86, frac);

        applyCrispLayer(zoomLayers[segIdx], a0.gx, a0.gy, curX, curY, outScale, 1, cw, ch);
        applyCrispLayer(zoomLayers[segIdx + 1], a1.gx, a1.gy, curX, curY, 1.0, inAlpha, cw, ch);
      } else {
        const a4 = anchors[4];
        const extraScale = 1 + (z - 4.0);
        applyCrispLayer(zoomLayers[3], 0, 0, 0, 0, 1, 0, cw, ch);
        applyCrispLayer(zoomLayers[4], a4.gx, a4.gy, a4.gx, a4.gy, extraScale, 1, cw, ch);
      }

      if (ablaufAtmo) ablaufAtmo.setZoomFactor(1 + (Math.min(z, 4) / 4) * 1.6);

      let activeIdx = 0;
      if (p >= 0.79) activeIdx = 3;
      else if (p >= 0.52) activeIdx = 2;
      else if (p >= 0.23) activeIdx = 1;

      stepCards.forEach((card, idx) => card.classList.toggle('is-active', idx === activeIdx));
      navBtns.forEach((btn, idx) => btn.classList.toggle('is-active', idx === activeIdx));
    }

    function tickSmoothZoom() {
      const diff = targetProgress - currentProgress;
      if (Math.abs(diff) > 0.00025 && !prefersReduced) {
        currentProgress += diff * 0.18;
        renderZoomAtProgress(currentProgress);
        animFrameId = window.requestAnimationFrame(tickSmoothZoom);
      } else {
        currentProgress = targetProgress;
        renderZoomAtProgress(currentProgress);
        animFrameId = null;
      }
    }

    function updateScrollScene(instant) {
      if (navbar) navbar.classList.toggle('scrolled', window.scrollY > 44);
      updateHeroLogoMorph();
      if (!ablaufTrack || !zoomStage) return;

      if (window.innerWidth <= 768) {
        if (animFrameId) {
          window.cancelAnimationFrame(animFrameId);
          animFrameId = null;
        }
        renderZoomAtProgress(0);
        return;
      }

      const rect = ablaufTrack.getBoundingClientRect();
      const scrollable = Math.max(ablaufTrack.offsetHeight - window.innerHeight, 1);
      targetProgress = Math.min(Math.max(-rect.top / scrollable, 0), 1);

      if (instant === true || prefersReduced) {
        currentProgress = targetProgress;
        renderZoomAtProgress(currentProgress);
        return;
      }
      if (!animFrameId) {
        animFrameId = window.requestAnimationFrame(tickSmoothZoom);
      }
    }

    window.addEventListener('scroll', () => updateScrollScene(false), { passive: true });
    window.addEventListener('resize', () => updateScrollScene(true), { passive: true });
    window.addEventListener('load', () => updateScrollScene(true), { passive: true });
    updateScrollScene(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNewHorizonApp);
  } else {
    initNewHorizonApp();
  }
})();

