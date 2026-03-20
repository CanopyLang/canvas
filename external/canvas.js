// Canopy Canvas FFI — Custom element, command replay, texture loading, events
//
// Imported in Canvas.Image module via:
//   foreign import javascript "external/canvas.js" as CanvasFFI


// ============================================================================
// TEXTURE LOADING EVENT HANDLER
// ============================================================================

/**
 * Create a virtual-dom event handler attribute that fires when textures
 * finish loading. The custom element dispatches a "canopyTexturesLoaded"
 * event with the loaded texture results.
 *
 * @canopy-type (List ( TextureSource, Maybe Texture ) -> msg) -> VirtualDom.Attribute msg
 * @name onTexturesLoaded
 */
var onTexturesLoaded = function(toMsg) {
	return A2(_VirtualDom_on, 'canopyTexturesLoaded',
		_VirtualDom_Handler(
			A2(_Json_map, toMsg, _Json_decodePrim(function(event) {
				return event.detail || _List_Nil;
			}))
		, function() { return { stopPropagation: false, preventDefault: false }; }
		)
	);
};


// ============================================================================
// CUSTOM ELEMENT REGISTRATION
// ============================================================================

if (typeof customElements !== 'undefined' && !customElements.get('canvas-element')) {
	customElements.define('canvas-element', class extends HTMLElement {
		constructor() {
			super();
			this._canvas = null;
			this._ctx = null;
			this._textures = new Map();
			this._dpr = window.devicePixelRatio || 1;
			this._dprQuery = null;
			this._dprHandler = null;
			this._abortController = null;
		}

		connectedCallback() {
			// Create internal canvas element
			this._canvas = document.createElement('canvas');
			this._canvas.style.display = 'block';
			this.appendChild(this._canvas);
			this._ctx = this._canvas.getContext('2d');
			this._abortController = new AbortController();

			// Watch for DPR changes (e.g., moving between monitors)
			this._watchDpr();

			// Initial render
			this._updateSize();
			this._render();
		}

		disconnectedCallback() {
			// Stop watching DPR changes
			if (this._dprQuery && this._dprHandler) {
				this._dprQuery.removeEventListener('change', this._dprHandler);
				this._dprQuery = null;
				this._dprHandler = null;
			}
			// Cancel any in-flight texture load promises
			if (this._abortController) {
				this._abortController.abort();
				this._abortController = null;
			}
			// Release the 2D rendering context
			this._ctx = null;
			this._canvas = null;
		}

		static get observedAttributes() {
			return ['width', 'height'];
		}

		attributeChangedCallback() {
			if (this._canvas) {
				this._updateSize();
				this._render();
			}
		}

		// Property setters for virtual-dom integration
		set canopyCanvasCommands(cmds) {
			this._commands = cmds;
			if (this._ctx) {
				this._render();
			}
		}

		set canopyCanvasTextures(sources) {
			this._loadTextures(sources);
		}

		_watchDpr() {
			var self = this;
			// Remove any existing listener before registering a new one to
			// prevent accumulation when _watchDpr is called recursively after
			// a DPR change event fires.
			if (this._dprQuery && this._dprHandler) {
				this._dprQuery.removeEventListener('change', this._dprHandler);
			}
			this._dprHandler = function() {
				self._dpr = window.devicePixelRatio || 1;
				self._updateSize();
				self._render();
				// Re-register for the next DPR change (e.g. moving between monitors again)
				self._watchDpr();
			};
			this._dprQuery = window.matchMedia('(resolution: ' + this._dpr + 'dppx)');
			this._dprQuery.addEventListener('change', this._dprHandler, { once: true });
		}

		_updateSize() {
			var w = parseInt(this.getAttribute('width') || '300', 10);
			var h = parseInt(this.getAttribute('height') || '150', 10);
			this._dpr = window.devicePixelRatio || 1;
			this._canvas.width = w * this._dpr;
			this._canvas.height = h * this._dpr;
			this._canvas.style.width = w + 'px';
			this._canvas.style.height = h + 'px';
			this.style.width = w + 'px';
			this.style.height = h + 'px';
			this._ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
		}

		_loadTextures(sources) {
			if (!sources || !Array.isArray(sources)) return;
			var self = this;
			var promises = sources.map(function(src) {
				return new Promise(function(resolve) {
					if (src.type === 'url') {
						var img = new Image();
						img.crossOrigin = 'anonymous';
						img.onload = function() {
							var info = { width: img.naturalWidth, height: img.naturalHeight };
							var texture = { $: 'Texture', a: info, b: _Json_wrap(img) };
							var srcVal = { $: 'TextureUrl', a: src.url };
							resolve({ source: srcVal, texture: { $: 'Just', a: texture } });
						};
						img.onerror = function() {
							var srcVal = { $: 'TextureUrl', a: src.url };
							resolve({ source: srcVal, texture: { $: 'Nothing' } });
						};
						img.src = src.url;
					} else {
						resolve({ source: src, texture: { $: 'Nothing' } });
					}
				});
			});

			Promise.all(promises).then(function(results) {
				// Build Canopy list of (TextureSource, Maybe Texture)
				var list = _List_Nil;
				for (var i = results.length - 1; i >= 0; i--) {
					var r = results[i];
					list = _List_Cons(
						_Utils_Tuple2(r.source, r.texture),
						list
					);
				}
				// Dispatch custom event
				self.dispatchEvent(new CustomEvent('canopyTexturesLoaded', {
					detail: list,
					bubbles: false
				}));
			});
		}

		_render() {
			if (!this._commands || !this._ctx) return;
			var ctx = this._ctx;
			var dpr = this._dpr;

			// Reset transform and clear
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			// Process each renderable command
			var cmds = this._commands;
			if (Array.isArray(cmds)) {
				for (var i = 0; i < cmds.length; i++) {
					this._renderCommand(ctx, cmds[i]);
				}
			}
		}

		_renderCommand(ctx, cmd) {
			if (!cmd || !cmd.t) return;

			switch (cmd.t) {
				case 'clear':
					ctx.clearRect(cmd.x, cmd.y, cmd.w, cmd.h);
					break;

				case 'shapes':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					if (cmd.d) {
						for (var i = 0; i < cmd.d.length; i++) {
							this._drawShape(ctx, cmd.d[i]);
						}
					}
					ctx.restore();
					break;

				case 'text':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					var maxW = this._getMaxWidth(cmd.s);
					if (this._hasFill(cmd.s)) {
						if (maxW !== null) {
							ctx.fillText(cmd.d, cmd.x, cmd.y, maxW);
						} else {
							ctx.fillText(cmd.d, cmd.x, cmd.y);
						}
					}
					if (this._hasStroke(cmd.s)) {
						if (maxW !== null) {
							ctx.strokeText(cmd.d, cmd.x, cmd.y, maxW);
						} else {
							ctx.strokeText(cmd.d, cmd.x, cmd.y);
						}
					}
					// Default to fill if neither fill nor stroke specified
					if (!this._hasFill(cmd.s) && !this._hasStroke(cmd.s)) {
						if (maxW !== null) {
							ctx.fillText(cmd.d, cmd.x, cmd.y, maxW);
						} else {
							ctx.fillText(cmd.d, cmd.x, cmd.y);
						}
					}
					ctx.restore();
					break;

				case 'image':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					var img = _Json_unwrap(cmd.d);
					if (img) {
						ctx.drawImage(img, cmd.x, cmd.y);
					}
					ctx.restore();
					break;

				case 'imageClipped':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					var img2 = _Json_unwrap(cmd.d);
					if (img2 && cmd.src) {
						ctx.drawImage(img2,
							cmd.src.sx, cmd.src.sy, cmd.src.sw, cmd.src.sh,
							cmd.x, cmd.y, cmd.src.sw, cmd.src.sh
						);
					}
					ctx.restore();
					break;

				case 'imageScaled':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					var img3 = _Json_unwrap(cmd.d);
					if (img3 && cmd.src && cmd.dst) {
						ctx.drawImage(img3,
							cmd.src.sx, cmd.src.sy, cmd.src.sw, cmd.src.sh,
							cmd.dst.dx, cmd.dst.dy, cmd.dst.dw, cmd.dst.dh
						);
					}
					ctx.restore();
					break;

				case 'imageSized':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					var img4 = _Json_unwrap(cmd.d);
					if (img4) {
						ctx.drawImage(img4, cmd.x, cmd.y, cmd.w, cmd.h);
					}
					ctx.restore();
					break;

				case 'group':
					ctx.save();
					this._applySettings(ctx, cmd.s);
					if (cmd.d && Array.isArray(cmd.d)) {
						for (var j = 0; j < cmd.d.length; j++) {
							this._renderCommand(ctx, cmd.d[j]);
						}
					}
					ctx.restore();
					break;
			}
		}

		_applySettings(ctx, settings) {
			if (!settings || !Array.isArray(settings)) return;
			for (var i = 0; i < settings.length; i++) {
				var s = settings[i];
				if (!s || !s.c) continue;
				this._applySetting(ctx, s);
			}
		}

		_applySetting(ctx, s) {
			switch (s.c) {
				case 'fill':
					ctx.fillStyle = s.v;
					break;
				case 'fillGradient':
					ctx.fillStyle = this._createGradient(ctx, s.v);
					break;
				case 'fillPattern':
					ctx.fillStyle = this._createPattern(ctx, s.v);
					break;
				case 'stroke':
					ctx.strokeStyle = s.v;
					break;
				case 'strokeGradient':
					ctx.strokeStyle = this._createGradient(ctx, s.v);
					break;
				case 'strokePattern':
					ctx.strokeStyle = this._createPattern(ctx, s.v);
					break;
				case 'lineWidth':
					ctx.lineWidth = s.v;
					break;
				case 'lineCap':
					ctx.lineCap = s.v;
					break;
				case 'lineJoin':
					ctx.lineJoin = s.v;
					break;
				case 'miterLimit':
					ctx.miterLimit = s.v;
					break;
				case 'lineDash':
					ctx.setLineDash(s.v);
					break;
				case 'lineDashOffset':
					ctx.lineDashOffset = s.v;
					break;
				case 'alpha':
					ctx.globalAlpha = s.v;
					break;
				case 'compositeOperation':
					ctx.globalCompositeOperation = s.v;
					break;
				case 'shadowBlur':
					ctx.shadowBlur = s.v;
					break;
				case 'shadowColor':
					ctx.shadowColor = s.v;
					break;
				case 'shadowOffsetX':
					ctx.shadowOffsetX = s.v;
					break;
				case 'shadowOffsetY':
					ctx.shadowOffsetY = s.v;
					break;
				case 'font':
					ctx.font = s.v;
					break;
				case 'textAlign':
					ctx.textAlign = s.v;
					break;
				case 'textBaseline':
					ctx.textBaseline = s.v;
					break;
				case 'direction':
					ctx.direction = s.v;
					break;
				case 'translate':
					ctx.translate(s.x, s.y);
					break;
				case 'rotate':
					ctx.rotate(s.v);
					break;
				case 'scale':
					ctx.scale(s.x, s.y);
					break;
				case 'transform':
					ctx.transform(s.a, s.b, s.cc, s.d, s.e, s.f);
					break;
				case 'rotateAround':
					ctx.translate(s.x, s.y);
					ctx.rotate(s.v);
					ctx.translate(-s.x, -s.y);
					break;
				case 'scaleAround':
					ctx.translate(s.x, s.y);
					ctx.scale(s.sx, s.sy);
					ctx.translate(-s.x, -s.y);
					break;
				case 'clip':
					this._clipShape(ctx, s.v);
					break;
			}
		}

		_drawShape(ctx, shape) {
			if (!shape || !shape.s) return;
			ctx.beginPath();

			switch (shape.s) {
				case 'rect':
					ctx.rect(shape.x, shape.y, shape.w, shape.h);
					break;

				case 'roundRect':
					if (ctx.roundRect) {
						ctx.roundRect(shape.x, shape.y, shape.w, shape.h, shape.r);
					} else {
						this._roundRectFallback(ctx, shape.x, shape.y, shape.w, shape.h,
							shape.r, shape.r, shape.r, shape.r);
					}
					break;

				case 'roundRectWith':
					if (ctx.roundRect) {
						ctx.roundRect(shape.x, shape.y, shape.w, shape.h,
							[shape.tl, shape.tr, shape.br, shape.bl]);
					} else {
						this._roundRectFallback(ctx, shape.x, shape.y, shape.w, shape.h,
							shape.tl, shape.tr, shape.br, shape.bl);
					}
					break;

				case 'circle':
					ctx.arc(shape.x, shape.y, shape.r, 0, 2 * Math.PI);
					break;

				case 'arc':
					ctx.arc(shape.x, shape.y, shape.r, shape.sa, shape.ea, shape.ac);
					break;

				case 'ellipse':
					ctx.ellipse(shape.x, shape.y, shape.rx, shape.ry,
						shape.rot, shape.sa, shape.ea, shape.ac);
					break;

				case 'path':
					ctx.moveTo(shape.x, shape.y);
					if (shape.segs) {
						for (var i = 0; i < shape.segs.length; i++) {
							this._drawPathSegment(ctx, shape.segs[i]);
						}
					}
					break;
			}

			// Apply fill and/or stroke
			if (this._hasFillCtx(ctx)) ctx.fill();
			if (this._hasStrokeCtx(ctx)) ctx.stroke();
		}

		_drawPathSegment(ctx, seg) {
			if (!seg || !seg.p) return;
			switch (seg.p) {
				case 'line':
					ctx.lineTo(seg.x, seg.y);
					break;
				case 'quadratic':
					ctx.quadraticCurveTo(seg.cpx, seg.cpy, seg.x, seg.y);
					break;
				case 'bezier':
					ctx.bezierCurveTo(seg.cp1x, seg.cp1y, seg.cp2x, seg.cp2y, seg.x, seg.y);
					break;
				case 'arcTo':
					ctx.arcTo(seg.cp1x, seg.cp1y, seg.cp2x, seg.cp2y, seg.r);
					break;
				case 'close':
					ctx.closePath();
					break;
			}
		}

		_clipShape(ctx, shape) {
			if (!shape || !shape.s) return;
			ctx.beginPath();
			switch (shape.s) {
				case 'rect':
					ctx.rect(shape.x, shape.y, shape.w, shape.h);
					break;
				case 'circle':
					ctx.arc(shape.x, shape.y, shape.r, 0, 2 * Math.PI);
					break;
				case 'ellipse':
					ctx.ellipse(shape.x, shape.y, shape.rx, shape.ry,
						shape.rot, shape.sa, shape.ea, shape.ac);
					break;
				case 'path':
					ctx.moveTo(shape.x, shape.y);
					if (shape.segs) {
						for (var i = 0; i < shape.segs.length; i++) {
							this._drawPathSegment(ctx, shape.segs[i]);
						}
					}
					break;
			}
			ctx.clip();
		}

		_createGradient(ctx, g) {
			var grad;
			switch (g.g) {
				case 'linear':
					grad = ctx.createLinearGradient(g.x1, g.y1, g.x2, g.y2);
					break;
				case 'radial':
					grad = ctx.createRadialGradient(g.x1, g.y1, g.r1, g.x2, g.y2, g.r2);
					break;
				case 'conic':
					if (ctx.createConicGradient) {
						grad = ctx.createConicGradient(g.angle, g.x, g.y);
					} else {
						return '#000';
					}
					break;
				default:
					return '#000';
			}
			if (g.stops) {
				for (var i = 0; i < g.stops.length; i++) {
					grad.addColorStop(g.stops[i].o, g.stops[i].c);
				}
			}
			return grad;
		}

		_createPattern(ctx, p) {
			if (p.tex) {
				var img = _Json_unwrap(p.tex);
				if (img) {
					return ctx.createPattern(img, p.rep || 'repeat');
				}
			}
			return '#000';
		}

		_roundRectFallback(ctx, x, y, w, h, tl, tr, br, bl) {
			ctx.moveTo(x + tl, y);
			ctx.lineTo(x + w - tr, y);
			ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
			ctx.lineTo(x + w, y + h - br);
			ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
			ctx.lineTo(x + bl, y + h);
			ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
			ctx.lineTo(x, y + tl);
			ctx.quadraticCurveTo(x, y, x + tl, y);
			ctx.closePath();
		}

		_hasFill(settings) {
			if (!settings) return false;
			for (var i = 0; i < settings.length; i++) {
				var c = settings[i] && settings[i].c;
				if (c === 'fill' || c === 'fillGradient' || c === 'fillPattern') return true;
			}
			return false;
		}

		_hasStroke(settings) {
			if (!settings) return false;
			for (var i = 0; i < settings.length; i++) {
				var c = settings[i] && settings[i].c;
				if (c === 'stroke' || c === 'strokeGradient' || c === 'strokePattern') return true;
			}
			return false;
		}

		_hasFillCtx(ctx) {
			return ctx.fillStyle !== 'rgba(0, 0, 0, 0)';
		}

		_hasStrokeCtx(ctx) {
			return ctx.strokeStyle !== 'rgba(0, 0, 0, 0)';
		}

		_getMaxWidth(settings) {
			if (!settings) return null;
			for (var i = 0; i < settings.length; i++) {
				if (settings[i] && settings[i].c === 'maxWidth') {
					return settings[i].v;
				}
			}
			return null;
		}
	});
}
