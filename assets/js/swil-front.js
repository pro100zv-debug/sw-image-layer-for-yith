/**
 * SW Image Layer for YITH Product · ficha de producto
 *
 * 1. Prepara la lista del complemento elegido en los ajustes:
 *    buscador, mensaje «sin resultados» y texto de ayuda.
 * 2. Cuando hay una opción elegida, coloca su imagen sobre la primera
 *    foto de la galería (posición y ancho en % del producto).
 * 3. Si YITH oculta la lista (por ejemplo, se elige «No»), borra la
 *    opción elegida, el buscador y la imagen.
 * 4. Con una opción elegida, otro clic en el «Sí» solo pliega o despliega
 *    la lista: la elección, el precio y la imagen se mantienen.
 */
(function ($) {
	'use strict';

	var C = window.swilData || {};
	if (!C.addonId) {
		return;
	}

	/* Sí/no seguros aunque lleguen como texto ("0", "1", "yes") */
	function isOn(v) {
		return v === true || v === 1 || v === '1' || v === 'yes';
	}
	var ENABLED = isOn(C.enabled);
	var SEARCH = isOn(C.search);
	var SCROLL = C.scroll === undefined ? true : isOn(C.scroll);
	var LIGHTBOX = C.lightbox === undefined ? true : isOn(C.lightbox);

	/* El cliente acaba de elegir una opción con el ratón o el dedo */
	var userPick = false;

	var ADDON = '#yith-wapo-addon-' + C.addonId;
	var OPTION = '.yith-wapo-option';
	var INPUT = 'input.yith-wapo-option-value';
	var wasShown = null;
	var lastSrc = '';
	var queued = false;

	/* Lista plegada por el cliente (solo visual: YITH conserva la elección) */
	var collapsed = false;

	function norm(s) {
		s = (s || '').toString();
		if (s.normalize) {
			s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
		}
		return s.toLowerCase().replace(/\s+/g, ' ').trim();
	}

	/* ---------- Complemento ---------- */

	function getAddon() {
		return $(ADDON).first();
	}

	/* YITH oculta el complemento con style="display:none" (lógica condicional). */
	function isShown($a) {
		return $a.length > 0 && $a[0].style.display !== 'none' && $a.css('display') !== 'none';
	}

	function getSelected($a) {
		return $a.find(OPTION).filter(function () {
			var $o = $(this);
			return $o.hasClass('selected') || $o.find(INPUT).prop('checked');
		}).first();
	}

	function optionName($o) {
		return $.trim($o.find('label').first().text() || $o.find(INPUT).val() || '');
	}

	/* ---------- Plegar la lista ---------- */

	/*
	 * ¿Es esta opción la que hace aparecer la lista? YITH lo indica en el propio
	 * complemento: data-conditional_rule_addon="12-1" (varias, separadas por «|»).
	 */
	function isTrigger($a, option) {
		var rules = String($a.attr('data-conditional_rule_addon') || '').split('|');
		var states = String($a.attr('data-conditional_rule_addon_is') || '').split('|');
		var id = (option.id || '').replace('yith-wapo-option-', '');
		var pos = rules.indexOf(id);
		return id !== '' && pos !== -1 && states[pos] === 'selected' &&
			$a.attr('data-conditional_logic_display') !== 'hide';
	}

	function setCollapsed($a, value) {
		collapsed = value;
		if (!value) {
			/* Al volver a abrir: lista completa, con la opción elegida a la vista */
			$a.find('.swil-search input').val('');
			filter($a, '');
		}
		refresh();
		if (!value) {
			var list = $a.find('.options')[0];
			var selected = getSelected($a)[0];
			if (list && selected) {
				list.scrollTop += selected.getBoundingClientRect().top - list.getBoundingClientRect().top -
					(list.clientHeight - selected.offsetHeight) / 2;
			}
		}
	}

	/*
	 * Fase de captura: se ejecuta antes que YITH, que con un segundo clic en «Sí»
	 * quitaría la selección. También evita que YITH valide el formulario al pulsar
	 * «Cambiar» (lo hace con cualquier botón dentro de form.cart).
	 */
	function onToggleClick(e) {
		var t = e.target;
		if (!t || !t.closest) {
			return;
		}
		var $a = getAddon();
		if (!$a.length) {
			return;
		}

		if (t.closest(ADDON + ' .swil-chosen__change')) {
			e.preventDefault();
			e.stopImmediatePropagation();
			setCollapsed($a, false);
			return;
		}

		/* YITH hace clic por su cuenta en el input: solo cuenta el clic en la etiqueta */
		var option = t.closest(OPTION);
		if (!option || !t.closest('.label') || t.tagName === 'INPUT' || !isTrigger($a, option)) {
			return;
		}
		var input = option.querySelector(INPUT);
		var on = input ? input.checked : option.classList.contains('selected');
		if (!on || !isShown($a) || !getSelected($a).length) {
			return;
		}
		e.preventDefault();
		e.stopImmediatePropagation();
		setCollapsed($a, !collapsed);
	}

	function renderChosen($a, $selected) {
		var $box = $a.children('.swil-chosen');
		if (!$box.length || !$selected.length) {
			return;
		}
		var name = optionName($selected);
		var src = $selected.find('.image-container img, img').first().attr('src') || '';
		var key = name + '|' + src;
		if ($box.data('swilKey') === key) {
			return;
		}
		$box.data('swilKey', key);
		$box.find('.swil-chosen__name').text(name);
		var $img = $box.find('.swil-chosen__img');
		if (src) {
			$img.attr('src', src).removeAttr('hidden');
		} else {
			$img.removeAttr('src').attr('hidden', 'hidden');
		}
	}

	function setup($a) {
		if (!$a.length || $a.hasClass('swil-ready')) {
			return;
		}
		$a.addClass('swil-addon swil-ready');
		$a[0].style.setProperty('--swil-rows', C.rows || 5);

		var $container = $a.find('.options-container').first();
		var $options = $container.find('.options').first();

		if (C.hint) {
			var $hint = $('<p class="swil-hint" role="status"></p>').text(C.hint);
			var $header = $a.find('.addon-header').first();
			if ($header.length) {
				$header.after($hint);
			} else {
				$a.prepend($hint);
			}
		}

		/* Resumen que sustituye a la lista cuando está plegada */
		var $chosen = $(
			'<div class="swil-chosen">' +
			'<img class="swil-chosen__img" alt="" hidden>' +
			'<div class="swil-chosen__body">' +
			'<p class="swil-chosen__text"><span class="swil-chosen__label"></span> <strong class="swil-chosen__name"></strong></p>' +
			'<button type="button" class="swil-chosen__change"></button>' +
			'</div></div>'
		);
		$chosen.find('.swil-chosen__label').text(C.chosenText || '');
		$chosen.find('.swil-chosen__change').text(C.changeText || '');
		$a.append($chosen);

		if (SEARCH && $options.length) {
			var $search = $(
				'<div class="swil-search">' +
				'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>' +
				'<input type="search" autocomplete="off" spellcheck="false">' +
				'</div>'
			);
			$search.find('input').attr({ placeholder: C.placeholder || '', 'aria-label': C.placeholder || '' });
			$options.before($search);

			var $empty = $('<p class="swil-empty" hidden></p>').text(C.emptyText || '');
			$options.after($empty);

			$search.on('input', 'input', function () {
				filter($a, this.value);
			});
			/* Intro no envía el formulario del carrito */
			$search.on('keydown', 'input', function (e) {
				if (e.key === 'Enter') {
					e.preventDefault();
				}
			});
		}
	}

	function filter($a, query) {
		var q = norm(query);
		var visible = 0;

		$a.find(OPTION).each(function () {
			var $o = $(this);
			var text = $o.data('swilText');
			if (text === undefined) {
				text = norm($o.find('label').first().text() || $o.find(INPUT).val());
				$o.data('swilText', text);
			}
			var match = q === '' || text.indexOf(q) !== -1;
			$o.toggleClass('swil-hidden', !match);
			if (match) {
				visible++;
			}
		});

		var $empty = $a.find('.swil-empty');
		if (visible === 0) {
			$empty.removeAttr('hidden');
		} else {
			$empty.attr('hidden', 'hidden');
		}
		$a.find('.options').first().scrollTop(0);
	}

	function resetAddon($a) {
		$a.find(OPTION + '.selected').removeClass('selected');
		$a.find(INPUT).filter(function () {
			return this.checked;
		}).prop('checked', false).trigger('change');

		var $input = $a.find('.swil-search input');
		if ($input.length && $input.val() !== '') {
			$input.val('');
		}
		filter($a, '');
	}

	/* ---------- Galería ---------- */

	function getFigure() {
		var $gallery = $('.woocommerce-product-gallery').first();
		return $gallery.find('.woocommerce-product-gallery__image').filter(function () {
			return !$(this).closest('.swiper-slide-duplicate').length;
		}).first();
	}

	function getSwiper() {
		var found = null;
		$('.woocommerce-product-gallery').first().find('.wd-carousel, .swiper, .swiper-container').each(function () {
			if (this.swiper && !this.swiper.destroyed) {
				found = this.swiper;
				return false;
			}
		});
		return found;
	}

	function goToFirstSlide() {
		var sw = getSwiper();
		if (!sw) {
			return;
		}
		if (sw.params && sw.params.loop && sw.realIndex !== 0) {
			sw.slideToLoop(0);
		} else if (sw.activeIndex !== 0) {
			sw.slideTo(0);
		}
	}

	/* ---------- Desplazamiento hasta la foto ---------- */

	/* Alto de la cabecera fija (WoodMart, Elementor, barra de administración) */
	function headerOffset() {
		var bottom = 0;
		var els = document.querySelectorAll('#wpadminbar, header, .whb-header, .whb-sticky-header, .whb-main-header, .elementor-sticky--active, .site-header');
		for (var i = 0; i < els.length; i++) {
			var el = els[i];
			var pos = window.getComputedStyle(el).position;
			if (pos !== 'fixed' && pos !== 'sticky') {
				continue;
			}
			var r = el.getBoundingClientRect();
			if (r.height > 0 && r.top <= 1 && r.bottom > bottom && r.bottom < window.innerHeight / 2) {
				bottom = r.bottom;
			}
		}
		return bottom;
	}

	function scrollToGallery() {
		var gallery = document.querySelector('.woocommerce-product-gallery');
		if (!gallery) {
			return;
		}
		var target = Math.max(0, Math.round(window.pageYOffset + gallery.getBoundingClientRect().top - headerOffset() - 16));
		if (Math.abs(window.pageYOffset - target) < 8) {
			return;
		}
		try {
			window.scrollTo({ top: target, behavior: 'smooth' });
		} catch (e) {
			window.scrollTo(0, target);
		}
	}

	/* ---------- Vista ampliada (lightbox) ----------
	 * Se crea una copia de la foto grande con la imagen elegida ya dibujada
	 * y se pone en los atributos que leen los lightbox (href y data-large_image).
	 * Así funciona con cualquier lightbox, con zoom y gestos incluidos.
	 */
	var big = { key: '', url: '', loading: '' };

	function isBlob(u) {
		return typeof u === 'string' && u.indexOf('blob:') === 0;
	}

	function sameOrigin(u) {
		try {
			return new URL(u, window.location.href).origin === window.location.origin;
		} catch (e) {
			return true;
		}
	}

	function loadImage(u) {
		return new Promise(function (resolve, reject) {
			var im = new Image();
			if (!sameOrigin(u)) {
				im.crossOrigin = 'anonymous';
			}
			im.onload = function () { resolve(im); };
			im.onerror = reject;
			im.src = u;
		});
	}

	function buildComposite(photoUrl, layerUrl, z) {
		return Promise.all([loadImage(photoUrl), loadImage(layerUrl)]).then(function (imgs) {
			var photo = imgs[0], layer = imgs[1];
			var W = photo.naturalWidth, H = photo.naturalHeight;
			if (!W || !H || !layer.naturalWidth) {
				throw new Error('size');
			}
			var canvas = document.createElement('canvas');
			canvas.width = W;
			canvas.height = H;
			var ctx = canvas.getContext('2d');
			ctx.drawImage(photo, 0, 0, W, H);
			var lw = W * z.w / 100;
			var lh = lw * layer.naturalHeight / layer.naturalWidth;
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(layer, W * z.x / 100 - lw / 2, H * z.y / 100 - lh / 2, lw, lh);
			return new Promise(function (resolve, reject) {
				canvas.toBlob(function (blob) {
					if (blob) {
						resolve(URL.createObjectURL(blob));
					} else {
						reject(new Error('blob'));
					}
				}, 'image/jpeg', 0.92);
			});
		});
	}

	/* Guarda una sola vez el valor original para que WooCommerce pueda restaurarlo al cambiar de variación */
	function keepOriginal($el, attr) {
		if ($el.length && $el.attr('data-o_' + attr) === undefined) {
			var v = $el.attr(attr);
			$el.attr('data-o_' + attr, v ? v : '');
		}
	}

	function setBigAttrs($link, $img, url) {
		if ($link.length) {
			keepOriginal($link, 'href');
			$link.attr('href', url);
		}
		if ($img.length && $img.attr('data-large_image') !== undefined) {
			keepOriginal($img, 'data-large_image');
			$img.attr('data-large_image', url);
		}
	}

	function restoreBig($figure) {
		var fig = $figure[0];
		if (!fig || !fig.hasAttribute('data-swil-orig-href')) {
			return;
		}
		var $link = $figure.find('a').first();
		var $img = $figure.find('img').not('.swil-layer img').first();
		if (isBlob($link.attr('href'))) {
			$link.attr('href', fig.getAttribute('data-swil-orig-href'));
		}
		if (isBlob($img.attr('data-large_image'))) {
			$img.attr('data-large_image', fig.getAttribute('data-swil-orig-large'));
		}
		fig.removeAttribute('data-swil-orig-href');
		fig.removeAttribute('data-swil-orig-large');
	}

	function updateBig($figure, src) {
		if (!LIGHTBOX || !$figure.length || !window.Promise || !window.URL || !URL.createObjectURL) {
			return;
		}
		var fig = $figure[0];
		var $link = $figure.find('a').first();
		var $img = $figure.find('img').not('.swil-layer img').first();

		/* Foto original actual: si el tema la ha cambiado (otra variación), se toma la nueva */
		var href = $link.attr('href') || '';
		var large = $img.attr('data-large_image') || '';
		if (!isBlob(href) && !isBlob(large)) {
			fig.setAttribute('data-swil-orig-href', href);
			fig.setAttribute('data-swil-orig-large', large);
		}

		if (!src) {
			restoreBig($figure);
			big.key = '';
			return;
		}

		var photo = fig.getAttribute('data-swil-orig-large') || fig.getAttribute('data-swil-orig-href') || $img.attr('src') || '';
		if (!photo || isBlob(photo)) {
			return;
		}

		var z = C.zone || {};
		var zone = { x: z.x !== undefined ? z.x : 50, y: z.y !== undefined ? z.y : 35, w: z.w !== undefined ? z.w : 18 };
		var key = photo + '|' + src + '|' + zone.x + '|' + zone.y + '|' + zone.w;

		if (key === big.key && big.url) {
			setBigAttrs($link, $img, big.url);
			return;
		}
		if (key === big.loading) {
			return;
		}
		big.loading = key;

		buildComposite(photo, src, zone).then(function (url) {
			if (big.loading !== key) {
				URL.revokeObjectURL(url);
				return;
			}
			big.loading = '';
			if (big.url) {
				URL.revokeObjectURL(big.url);
			}
			big.key = key;
			big.url = url;
			if (lastSrc === src && getFigure()[0] === fig) {
				setBigAttrs($link, $img, url);
				if (viewer) {
					viewer.img.src = url;
				}
			}
		}).catch(function () {
			/* Imagen de otro dominio sin permiso, por ejemplo: se queda la foto normal */
			big.loading = '';
		});
	}

	/* ---------- Visor propio ----------
	 * Si el tema no tiene lightbox, el clic abriría el archivo de la foto sin
	 * forma de cerrarlo. En ese caso se muestra aquí a pantalla completa.
	 * Se cierra con la X, con un clic fuera de la foto, con Esc o con «Atrás».
	 */
	var viewer = null;

	function viewerKeys(e) {
		if (e.key === 'Escape') {
			e.preventDefault();
			closeViewer();
		} else if (e.key === 'Tab') {
			/* La X es el único control: el foco no sale del visor */
			e.preventDefault();
			viewer.button.focus();
		}
	}

	function toggleViewerZoom(e) {
		var box = viewer.box, img = viewer.img;
		var r = img.getBoundingClientRect();
		if (box.classList.contains('swil-viewer--zoom')) {
			box.classList.remove('swil-viewer--zoom');
			return;
		}
		if (img.naturalWidth <= r.width + 1) {
			return;
		}
		var fx = (e.clientX - r.left) / r.width;
		var fy = (e.clientY - r.top) / r.height;
		box.classList.add('swil-viewer--zoom');
		/* El punto pulsado queda en el centro de la pantalla */
		viewer.stage.scrollLeft = img.offsetLeft + img.offsetWidth * fx - viewer.stage.clientWidth / 2;
		viewer.stage.scrollTop = img.offsetTop + img.offsetHeight * fy - viewer.stage.clientHeight / 2;
	}

	function openViewer(url, alt) {
		if (viewer) {
			return;
		}
		var box = document.createElement('div');
		box.className = 'swil-viewer';
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-modal', 'true');
		box.innerHTML =
			'<div class="swil-viewer__stage"><img class="swil-viewer__img"></div>' +
			'<button type="button" class="swil-viewer__close">' +
			'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>' +
			'</button>';

		viewer = {
			box: box,
			stage: box.querySelector('.swil-viewer__stage'),
			img: box.querySelector('.swil-viewer__img'),
			button: box.querySelector('.swil-viewer__close'),
			focus: document.activeElement,
			overflow: document.documentElement.style.overflow
		};
		viewer.img.alt = alt || '';
		viewer.img.src = url;
		viewer.button.setAttribute('aria-label', C.closeText || 'Close');
		if (alt) {
			box.setAttribute('aria-label', alt);
		}

		box.addEventListener('click', function (e) {
			e.stopPropagation();
			if (e.target === viewer.img) {
				toggleViewerZoom(e);
			} else {
				closeViewer();
			}
		});
		document.addEventListener('keydown', viewerKeys, true);

		document.body.appendChild(box);
		document.documentElement.style.overflow = 'hidden';
		viewer.button.focus({ preventScroll: true });

		/* «Atrás» del móvil cierra el visor sin salir del producto */
		window.history.pushState({ swilViewer: true }, '');
	}

	function removeViewer() {
		if (!viewer) {
			return;
		}
		var v = viewer;
		viewer = null;
		document.removeEventListener('keydown', viewerKeys, true);
		v.box.parentNode.removeChild(v.box);
		document.documentElement.style.overflow = v.overflow;
		if (v.focus && v.focus.focus) {
			v.focus.focus({ preventScroll: true });
		}
	}

	function closeViewer() {
		var own = window.history.state && window.history.state.swilViewer;
		removeViewer();
		if (own) {
			window.history.back();
		}
	}

	/* En window: se ejecuta después del tema. Si un lightbox ya ha atendido el clic, no se hace nada. */
	function onPhotoClick(e) {
		if (!LIGHTBOX || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
			return;
		}
		var link = e.target.closest ? e.target.closest('a') : null;
		var fig = getFigure()[0];
		if (!link || !fig || !fig.contains(link) || !fig.classList.contains('swil-has-layer')) {
			return;
		}
		var url = link.getAttribute('href');
		if (!url || url.charAt(0) === '#') {
			return;
		}
		e.preventDefault();
		var img = link.querySelector('img');
		openViewer(url, img ? img.alt : '');
	}

	function renderLayer(src) {
		var $figure = getFigure();

		/* Capas que hayan quedado en fotos antiguas (WoodMart puede rehacer la galería) */
		$('.swil-layer').filter(function () {
			return !$figure.length || this.parentNode !== $figure[0];
		}).remove();
		$('.swil-has-layer').not($figure).removeClass('swil-has-layer');

		if (!$figure.length) {
			return;
		}

		if (!src) {
			$figure.children('.swil-layer').remove();
			$figure.removeClass('swil-has-layer');
			return;
		}

		var $layer = $figure.children('.swil-layer');
		if (!$layer.length) {
			$layer = $('<span class="swil-layer" aria-hidden="true"><img alt="" decoding="async"></span>').appendTo($figure);
		}

		var z = C.zone || {};
		$layer[0].style.left = (z.x !== undefined ? z.x : 50) + '%';
		$layer[0].style.top = (z.y !== undefined ? z.y : 35) + '%';
		$layer[0].style.width = (z.w !== undefined ? z.w : 18) + '%';

		var img = $layer.find('img')[0];
		if (img.getAttribute('src') !== src) {
			img.setAttribute('src', src);
		}
		$figure.addClass('swil-has-layer');
	}

	/* ---------- Estado ---------- */

	function refresh() {
		queued = false;

		var $a = getAddon();
		if (!$a.length) {
			renderLayer('');
			return;
		}
		setup($a);

		var shown = isShown($a);
		if (wasShown === true && !shown) {
			resetAddon($a);
		}
		wasShown = shown;

		var $selected = shown ? getSelected($a) : $();
		var hasSelection = $selected.length > 0;
		$a.toggleClass('swil-has-selection', hasSelection);

		/* Sin opción elegida o con «No», la lista deja de estar plegada */
		if (!hasSelection) {
			collapsed = false;
		}
		renderChosen($a, $selected);
		$a.toggleClass('swil-collapsed', collapsed);
		/* Marca en el propio «Sí», por si el tema le añade una flecha */
		$(OPTION).filter(function () {
			return isTrigger($a, this);
		}).toggleClass('swil-folded', collapsed);

		/* Aviso de YITH (style="display:block") → resaltar el texto de ayuda */
		var minError = $a.find('.min-error')[0];
		var yithError = !!(minError && minError.style.display && minError.style.display !== 'none');
		$a.toggleClass('swil-error', yithError && !hasSelection);

		var src = '';
		if (ENABLED && hasSelection) {
			src = $selected.find('.image-container img, img').first().attr('src') || '';
		}

		renderLayer(src);

		var changed = src && src !== lastSrc;
		lastSrc = src;

		updateBig(getFigure(), src);

		if (changed) {
			goToFirstSlide();
			if (userPick && SCROLL) {
				scrollToGallery();
			}
		}
		userPick = false;
	}

	function schedule() {
		if (queued) {
			return;
		}
		queued = true;
		(window.requestAnimationFrame || window.setTimeout)(refresh, 16);
	}

	/* ---------- Arranque ---------- */

	$(function () {
		refresh();

		window.addEventListener('click', onToggleClick, true);
		window.addEventListener('click', onPhotoClick);
		window.addEventListener('popstate', removeViewer);

		$(document).on('click change', ADDON + ' ' + OPTION + ', ' + ADDON + ' ' + INPUT, function (e) {
			if (e.originalEvent) {
				userPick = true;
			}
			setTimeout(schedule, 0);
		});
		$(document).on('found_variation reset_data show_variation hide_variation', 'form.variations_form', function () {
			setTimeout(schedule, 60);
			setTimeout(schedule, 400);
		});

		if (!window.MutationObserver) {
			return;
		}

		/* Cambios de YITH: mostrar/ocultar, clase «selected», bloque redibujado */
		var form = document.querySelector('form.cart') || document.body;
		new MutationObserver(function (list) {
			for (var i = 0; i < list.length; i++) {
				var t = list[i].target;
				if (t.nodeType === 1 && t.closest && t.closest('.swil-search, .swil-hint, .swil-empty, .swil-chosen')) {
					continue;
				}
				schedule();
				return;
			}
		}).observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });

		/* La galería puede rehacerse al cambiar de variación */
		var gallery = document.querySelector('.woocommerce-product-gallery');
		if (gallery) {
			new MutationObserver(function (list) {
				for (var i = 0; i < list.length; i++) {
					var nodes = [].slice.call(list[i].addedNodes).concat([].slice.call(list[i].removedNodes));
					for (var j = 0; j < nodes.length; j++) {
						var n = nodes[j];
						if (n.nodeType === 1 && !(n.classList && n.classList.contains('swil-layer'))) {
							schedule();
							return;
						}
					}
				}
			}).observe(gallery, { subtree: true, childList: true });
		}
	});
})(jQuery);
