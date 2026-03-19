/**
 * FAN Courier FANBox locker picker for Journal3 / OpenCart
 * List + Map view (Leaflet / OpenStreetMap) — no API key required.
 */
(function ($) {
    'use strict';

    var PUDO_URL        = 'index.php?route=extension/module/fancourier/pudo';
    var SAVE_LOCKER_URL = 'index.php?route=extension/module/fancourier/saveLocker';
    var SESSION_KEY     = 'fanbox_lockers_v3';
    var FANBOX_CODES = ['FANbox', 'FANBox', 'fanbox'];

    var state = {
        lockers:      [],
        selected:     null,
        loaded:       false,
        view:         'list',   // 'list' | 'map'
        map:          null,     // Leaflet map instance
        markers:      null,     // Leaflet layer group
        userMarker:   null,     // user location marker
        userLatLng:   null,     // [lat, lng] or null
        leafletReady: false
    };

    // ─── Helpers ──────────────────────────────────────────────────────────────

    function isFanboxCode(code) {
        if (!code) return false;
        return FANBOX_CODES.some(function (fc) { return code.indexOf(fc) !== -1; });
    }

    function getCookie(name) {
        var m = document.cookie.match('(?:^|; )' + name + '=([^;]*)');
        return m ? decodeURIComponent(m[1]) : '';
    }

    function setCookie(name, value, hours) {
        var exp = new Date(Date.now() + hours * 36e5).toUTCString();
        document.cookie = name + '=' + encodeURIComponent(value) + ';expires=' + exp + ';path=/';
    }

    function escHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ─── Vue integration ──────────────────────────────────────────────────────

    function setVueLockerName(name) {
        var el = document.getElementById('fanbox-selected-label');
        if (el) el.innerHTML = name || 'Niciun locker selectat';
        // Also keep Vue data in sync for any other consumers
        var vm = window._QuickCheckout;
        if (vm) vm.fanboxLockerName = name || '';
    }

    function restoreSelection() {
        var vm = window._QuickCheckout;
        var name = vm && vm.fanboxLockerName ? vm.fanboxLockerName : '';
        if (name) {
            setVueLockerName(name);
            if (state.lockers.length) {
                state.selected = state.lockers.find(function (l) { return l.name === name; }) || null;
            }
        }
    }

    // ─── Fetch lockers ────────────────────────────────────────────────────────

    function fetchLockers(cb) {
        try {
            var cached = sessionStorage.getItem(SESSION_KEY);
            if (cached) {
                var parsed = JSON.parse(cached);
                if (parsed && parsed.length) {
                    state.lockers = parsed;
                    state.loaded  = true;
                    cb && cb(null);
                    return;
                }
            }
        } catch (e) {}

        $.ajax({
            url:      PUDO_URL,
            type:     'GET',
            dataType: 'json',
            success: function (data) {
                if (data.error) { cb && cb(data.error); return; }
                state.lockers = data.lockers || [];
                state.loaded  = true;
                try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(state.lockers)); } catch (e) {}
                cb && cb(null);
            },
            error: function () {
                cb && cb('Eroare la încărcarea lockerelor FAN Courier.');
            }
        });
    }

    // ─── Leaflet loader ───────────────────────────────────────────────────────

    function loadLeaflet(cb) {
        if (window.L) { cb(); return; }

        // CSS
        if (!document.getElementById('leaflet-css')) {
            var link = document.createElement('link');
            link.id   = 'leaflet-css';
            link.rel  = 'stylesheet';
            link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
            document.head.appendChild(link);
        }

        // JS
        var script = document.createElement('script');
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.onload = cb;
        document.head.appendChild(script);
    }

    // ─── Geolocation ─────────────────────────────────────────────────────────

    function drawUserMarker(lat, lng) {
        var L = window.L;
        if (!L || !state.map) return;

        var icon = L.divIcon({
            className: '',
            html: '<div style="width:14px;height:14px;border-radius:50%;' +
                  'background:#2980b9;border:3px solid #fff;' +
                  'box-shadow:0 0 0 2px #2980b9,0 1px 4px rgba(0,0,0,.4);"></div>',
            iconSize:   [14, 14],
            iconAnchor: [7, 7]
        });

        if (state.userMarker) {
            state.userMarker.setLatLng([lat, lng]);
        } else {
            state.userMarker = L.marker([lat, lng], { icon: icon, zIndexOffset: 1000 })
                .bindTooltip('Locația ta', { direction: 'top', offset: [0, -8] })
                .addTo(state.map);
        }
    }

    function isInRomania(lat, lng) {
        return lat >= 43.6 && lat <= 48.3 && lng >= 20.3 && lng <= 30.0;
    }

    function locateUser(panToUser) {
        if (!navigator.geolocation) return;

        navigator.geolocation.getCurrentPosition(function (pos) {
            var lat = pos.coords.latitude;
            var lng = pos.coords.longitude;
            if (!isInRomania(lat, lng)) return;
            state.userLatLng = [lat, lng];

            if (!state.map) return;

            drawUserMarker(lat, lng);

            if (panToUser) {
                state.map.setView([lat, lng], 12);
            }
        }, null, { timeout: 8000, maximumAge: 120000 });
    }

    // ─── Modal HTML ───────────────────────────────────────────────────────────

    var MODAL_ID = 'fanbox-locker-modal';

    function buildModal() {
        if ($('#' + MODAL_ID).length) return;

        var html = [
            '<div id="' + MODAL_ID + '" style="display:none;',
                'position:fixed;top:0;left:0;width:100%;height:100%;',
                'background:rgba(0,0,0,0.55);z-index:99999;overflow:auto;">',
              '<div style="',
                  'background:#fff;border-radius:6px;width:92%;max-width:700px;',
                  'margin:30px auto;display:flex;flex-direction:column;',
                  'max-height:calc(100vh - 60px);">',

                // Header
                '<div style="padding:12px 16px;border-bottom:1px solid #e0e0e0;',
                    'display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">',
                  '<strong style="font-size:15px;">',
                    '<i class="fa fa-map-marker" style="color:#e74c3c;margin-right:6px;"></i>',
                    'Selectează locker FANBox',
                  '</strong>',
                  '<div style="display:flex;align-items:center;gap:8px;">',
                    // View toggle
                    '<div style="display:flex;border:1px solid #ccc;border-radius:4px;overflow:hidden;">',
                      '<button id="fanbox-tab-list" type="button" style="',
                          'padding:4px 10px;border:none;cursor:pointer;font-size:12px;',
                          'background:#e74c3c;color:#fff;">',
                        '<i class="fa fa-list"></i> Listă',
                      '</button>',
                      '<button id="fanbox-tab-map" type="button" style="',
                          'padding:4px 10px;border:none;cursor:pointer;font-size:12px;',
                          'background:#fff;color:#333;">',
                        '<i class="fa fa-map"></i> Hartă',
                      '</button>',
                    '</div>',
                    '<button id="fanbox-modal-close" type="button" style="',
                        'background:none;border:none;font-size:22px;line-height:1;',
                        'cursor:pointer;color:#666;padding:0 4px;">&times;</button>',
                  '</div>',
                '</div>',

                // Filters
                '<div style="padding:10px 16px;border-bottom:1px solid #e0e0e0;flex-shrink:0;">',
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;">',
                    '<select id="fanbox-county" class="form-control" style="flex:1;min-width:130px;">',
                      '<option value="">— Toate județele —</option>',
                    '</select>',
                    '<select id="fanbox-city" class="form-control" style="flex:1;min-width:130px;">',
                      '<option value="">— Toate orașele —</option>',
                    '</select>',
                    '<input id="fanbox-search" type="text" class="form-control"',
                      ' placeholder="Caută locker..." style="flex:2;min-width:130px;">',
                  '</div>',
                '</div>',

                // List view
                '<div id="fanbox-list" style="overflow-y:auto;flex:1;min-height:220px;padding:8px 0;">',
                  '<div style="text-align:center;padding:30px;color:#999;">',
                    '<i class="fa fa-spinner fa-spin"></i> Se încarcă lockerele…',
                  '</div>',
                '</div>',

                // Map view (hidden initially)
                '<div id="fanbox-map-wrap" style="display:none;flex:1;min-height:380px;position:relative;">',
                  '<div id="fanbox-map" style="width:100%;height:100%;min-height:380px;"></div>',
                  '<button id="fanbox-locate-btn" type="button" title="Localizează-mă" style="',
                      'position:absolute;bottom:16px;right:10px;z-index:1000;',
                      'width:34px;height:34px;border-radius:4px;border:2px solid rgba(0,0,0,.2);',
                      'background:#fff;cursor:pointer;display:flex;align-items:center;',
                      'justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.25);">',
                    '<i class="fa fa-location-arrow" style="color:#2980b9;font-size:14px;"></i>',
                  '</button>',
                '</div>',

              '</div>',
            '</div>'
        ].join('');

        $('body').append(html);
    }

    // ─── Filter helpers ───────────────────────────────────────────────────────

    function getFiltered() {
        var county = $('#fanbox-county').val();
        var city   = $('#fanbox-city').val();
        var search = ($('#fanbox-search').val() || '').toLowerCase();

        return state.lockers.filter(function (l) {
            if (county && l.county !== county) return false;
            if (city   && l.city   !== city)   return false;
            if (search) {
                var hay = (l.name + ' ' + l.street + ' ' + l.city).toLowerCase();
                if (hay.indexOf(search) === -1) return false;
            }
            return true;
        });
    }

    function populateCounties() {
        var counties = [];
        state.lockers.forEach(function (l) {
            if (l.county && counties.indexOf(l.county) === -1) counties.push(l.county);
        });
        counties.sort();
        var $sel = $('#fanbox-county').empty().append('<option value="">— Toate județele —</option>');
        counties.forEach(function (c) { $sel.append('<option value="' + escHtml(c) + '">' + escHtml(c) + '</option>'); });
        if (state.selected && state.selected.county) $sel.val(state.selected.county);
    }

    function populateCities(county) {
        var cities = [];
        state.lockers.forEach(function (l) {
            if ((!county || l.county === county) && l.city && cities.indexOf(l.city) === -1) cities.push(l.city);
        });
        cities.sort();
        var $sel = $('#fanbox-city').empty().append('<option value="">— Toate orașele —</option>');
        cities.forEach(function (c) { $sel.append('<option value="' + escHtml(c) + '">' + escHtml(c) + '</option>'); });
        if (state.selected && state.selected.city && (!county || county === state.selected.county)) {
            $sel.val(state.selected.city);
        }
    }

    // ─── List view ────────────────────────────────────────────────────────────

    function renderList() {
        var filtered = getFiltered();

        if (!filtered.length) {
            $('#fanbox-list').html('<p style="padding:20px;color:#999;text-align:center;">Niciun locker găsit.</p>');
            return;
        }

        var rows = filtered.map(function (l) {
            var isSelected = state.selected && String(state.selected.id) === String(l.id);
            return [
                '<div onclick="window.FancourierLocker.selectById(\'' + String(l.id) + '\')" style="',
                    'padding:10px 16px;border-bottom:1px solid #f0f0f0;cursor:pointer;',
                    (isSelected ? 'background:#e8f5e9;' : ''),
                    'transition:background .15s;">',
                  '<strong>' + escHtml(l.name) + '</strong>',
                  (l.street || l.city
                    ? '<br><small style="color:#666;">' +
                        escHtml([l.street, l.city, l.county].filter(Boolean).join(', ')) +
                      '</small>'
                    : ''),
                  (isSelected
                    ? '<span style="float:right;color:#27ae60;font-size:12px;"><i class="fa fa-check-circle"></i> Selectat</span>'
                    : ''),
                '</div>'
            ].join('');
        });

        $('#fanbox-list').html(rows.join(''));
    }

    // ─── Map view ─────────────────────────────────────────────────────────────

    function renderMap() {
        var filtered = getFiltered();
        var L = window.L;
        if (!L) return;

        // Init map once
        if (!state.map) {
            state.map = L.map('fanbox-map').setView([45.9, 24.9], 7);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
                maxZoom: 18
            }).addTo(state.map);
            state.markers = L.layerGroup().addTo(state.map);
        }

        state.markers.clearLayers();

        var bounds = [];

        filtered.forEach(function (l) {
            if (!l.lat || !l.lng) return;
            var lat = parseFloat(l.lat);
            var lng = parseFloat(l.lng);
            if (isNaN(lat) || isNaN(lng)) return;

            var isSelected = state.selected && String(state.selected.id) === String(l.id);

            var icon = L.divIcon({
                className: '',
                html: '<div style="width:12px;height:12px;border-radius:50%;background:' +
                      (isSelected ? '#27ae60' : '#e74c3c') +
                      ';border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);"></div>',
                iconSize:   [12, 12],
                iconAnchor: [6, 6]
            });

            var marker = L.marker([lat, lng], { icon: icon });
            var popup  = L.popup({ maxWidth: 220 }).setContent(
                '<strong>' + escHtml(l.name) + '</strong>' +
                (l.street ? '<br><small>' + escHtml([l.street, l.city].filter(Boolean).join(', ')) + '</small>' : '') +
                '<br><button type="button" onclick="window.FancourierLocker.select(\'' + String(l.id) + '\')" ' +
                    'style="margin-top:6px;padding:4px 10px;background:#e74c3c;color:#fff;border:none;' +
                    'border-radius:3px;cursor:pointer;font-size:12px;">Selectează</button>'
            );
            marker.bindPopup(popup);

            if (isSelected) marker.openPopup();

            state.markers.addLayer(marker);
            bounds.push([lat, lng]);
        });

        // Fit to visible markers (or Romania if nothing)
        if (bounds.length) {
            state.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
        }

        // Redraw user location marker if already acquired
        if (state.userLatLng) {
            drawUserMarker(state.userLatLng[0], state.userLatLng[1]);
        }

        // Fix Leaflet tile rendering when container was hidden
        setTimeout(function () {
            if (state.map) state.map.invalidateSize();
        }, 50);
    }

    function switchToMap() {
        state.view = 'map';
        $('#fanbox-list').hide();
        $('#fanbox-map-wrap').show();
        $('#fanbox-tab-list').css({ background: '#fff', color: '#333' });
        $('#fanbox-tab-map').css({ background: '#e74c3c', color: '#fff' });

        loadLeaflet(function () {
            state.leafletReady = true;
            renderMap();
            // Auto-locate on first map open (browser will prompt for permission)
            locateUser(true);
        });
    }

    function switchToList() {
        state.view = 'list';
        $('#fanbox-map-wrap').hide();
        $('#fanbox-list').show();
        $('#fanbox-tab-map').css({ background: '#fff', color: '#333' });
        $('#fanbox-tab-list').css({ background: '#e74c3c', color: '#fff' });
        renderList();
    }

    // ─── Open / close modal ───────────────────────────────────────────────────

    function openModal() {
        buildModal();
        $('#' + MODAL_ID).show();
        $('body').css('overflow', 'hidden');

        var onReady = function () {
            populateCounties();
            populateCities($('#fanbox-county').val());
            if (state.view === 'map') {
                switchToMap();
            } else {
                switchToList();
            }
        };

        if (state.loaded) {
            onReady();
        } else {
            $('#fanbox-list').html(
                '<div style="text-align:center;padding:30px;color:#999;">' +
                '<i class="fa fa-spinner fa-spin"></i> Se încarcă lockerele…</div>'
            );
            fetchLockers(function (err) {
                if (err) {
                    $('#fanbox-list').html(
                        '<p style="padding:20px;color:#c0392b;text-align:center;">' + escHtml(err) + '</p>'
                    );
                    return;
                }
                onReady();
            });
        }
    }

    function closeModal() {
        $('#' + MODAL_ID).hide();
        $('body').css('overflow', '');
    }

    // ─── Select a locker (also exposed for map popup button) ──────────────────

    function selectLockerById(id) {
        var locker = state.lockers.find(function (l) { return String(l.id) === String(id); });
        if (locker) selectLocker(locker);
    }

    function fillCheckoutAddress(locker) {
        var vm = window._QuickCheckout;
        if (!vm || !vm.$data || !vm.$data.order_data) return;
        if (locker.city)   vm.$data.order_data.shipping_city   = locker.city;
        if (locker.county) vm.$data.order_data.shipping_zone   = locker.county;
    }

    function selectLocker(locker) {
        state.selected = locker;
        $.post(SAVE_LOCKER_URL, {
            locker_id:     String(locker.id),
            locker_code:   String(locker.code || locker.id),
            locker_name:   locker.name,
            locker_county: locker.county,
            locker_city:   locker.city
        });
        setVueLockerName(locker.name);
        fillCheckoutAddress(locker);
        closeModal();
    }

    // ─── Event bindings ───────────────────────────────────────────────────────

    function refreshView() {
        if (state.view === 'map' && state.leafletReady) {
            renderMap();
        } else {
            renderList();
        }
    }

    function bindEvents() {
        $(document).on('click', '#fanbox-modal-close', closeModal);
        $(document).on('click', '#' + MODAL_ID, function (e) {
            if ($(e.target).is('#' + MODAL_ID)) closeModal();
        });

        $(document).on('click', '#fanbox-tab-list', switchToList);
        $(document).on('click', '#fanbox-tab-map',  switchToMap);
        $(document).on('click', '#fanbox-locate-btn', function () { locateUser(true); });

        $(document).on('change', '#fanbox-county', function () {
            populateCities($(this).val());
            $('#fanbox-city').val('');
            refreshView();
        });

        $(document).on('change', '#fanbox-city', refreshView);

        var searchTimer;
        $(document).on('input keyup', '#fanbox-search', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(refreshView, 250);
        });

    }

    // ─── Bootstrap ───────────────────────────────────────────────────────────

    $(function () {
        var vmReady = setInterval(function () {
            if (window._QuickCheckout) {
                clearInterval(vmReady);
                restoreSelection();
            }
        }, 50);

        bindEvents();

        setTimeout(function () { fetchLockers(null); }, 1500);
    });

    // Expose globally
    window.FancourierLocker = {
        open:      openModal,
        select:    selectLockerById,
        selectById: selectLockerById
    };

})(jQuery);
