let datosCompletos = [];
let categoriaActual = 'todos';
let filtroEstadoActual = 'todos';
let currentSearchTerm = '';

// Función para escapar HTML y prevenir XSS
function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Función para validar URLs seguras (http, https o rutas locales permitidas)
function getSafeRawUrl(url, fallback = 'imagenes/funkoLogoNOHAYFOTO.jpg') {
    if (!url || typeof url !== 'string') return fallback;
    if (url.startsWith('http')) return url;
    if (url.startsWith('imagenes/')) return url;
    if (url.startsWith('../imagenes/')) return url.replace('../', '');
    if (url.startsWith('../../imagenes/')) return url.replace('../../', '');
    return fallback;
}

function getSafeUrl(url, fallback = 'imagenes/funkoLogoNOHAYFOTO.jpg') {
    return esc(getSafeRawUrl(url, fallback));
}

// Función para resaltar el texto buscado
function highlight(text, term) {
    if (!term || term.trim() === '') return text;
    // Escapamos caracteres especiales de regex en el término de búsqueda
    const cleanTerm = term.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
    const regex = new RegExp(`(${cleanTerm})`, 'gi');
    return text.replace(regex, '<span class="search-highlight">$1</span>');
}

let statsReveladas = false;
let indicesFotos = {};
let modosImagenes = {};
let idAbiertoLightbox = null;
let xDown = null;                                                        
let yDown = null;

// El modo secreto se activa por sesión (se borra al cerrar la pestaña)
let esModoSecreto = (sessionStorage.getItem('modoSecreto') === 'true');
let sesionIniciada = (sessionStorage.getItem('sesionIniciada') === 'true');

document.addEventListener('DOMContentLoaded', () => {
    cargarDatos();
    
    // Forzamos scroll al principio al cargar con un pequeño retardo
    setTimeout(() => window.scrollTo(0, 0), 100);
    
    // Solo mostramos el modal si es la primera vez que entramos en esta sesión
    if (!sesionIniciada) {
        document.getElementById('passwordModal').style.display = 'flex';
        
        // Permitir pulsar Enter en el input
        document.getElementById('passwordInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') verificarPassword();
        });
    }
});

function verificarPassword() {
    const passInput = document.getElementById('passwordInput');
    const pass = passInput.value;
    
    // Quitamos el foco del input para evitar que el móvil se quede "enganchado" en él
    if (passInput) passInput.blur();

    // Marcamos que la sesión ha iniciado para que no vuelva a pedir la clave al navegar
    sessionStorage.setItem('sesionIniciada', 'true');
    sesionIniciada = true;

    // Contraseña: 1
    if (pass === '1') {
        sessionStorage.setItem('modoSecreto', 'true');
        esModoSecreto = true;
        // Recargamos los datos para aplicar la lógica de modo secreto
        filtrarTodo();
    } else {
        // Si la clave es mal, nos aseguramos de que no esté el modo secreto activo
        sessionStorage.removeItem('modoSecreto');
        esModoSecreto = false;
    }
    
    cerrarPasswordModal();
    // Forzamos el scroll al principio con un pequeño retardo para asegurar que el navegador lo procese
    setTimeout(() => window.scrollTo(0, 0), 100);
}

function cerrarPasswordModal() {
    document.documentElement.classList.remove('auth-pending');
    document.getElementById('passwordModal').style.display = 'none';
}

function normalizarClaveTexto(texto) {
    if (texto === null || texto === undefined) return '';
    return String(texto)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

function normalizarNroFunko(nro) {
    const raw = String(nro ?? '').trim();
    if (!raw) return '';
    return raw.replace(/^0+(\d+)$/, '$1');
}

function normalizarRutaImagen(ruta) {
    if (!ruta || typeof ruta !== 'string') return '';
    const limpia = ruta.trim();
    if (!limpia) return '';
    if (limpia.startsWith('http') || limpia.startsWith('imagenes/')) {
        return limpia;
    }
    if (limpia.startsWith('../imagenes/')) {
        return limpia.replace('../', '');
    }
    if (limpia.startsWith('../../imagenes/')) {
        return limpia.replace('../../', '');
    }
    if (limpia.startsWith('funkos/')) {
        return 'imagenes/' + limpia;
    }
    return 'imagenes/funkos/' + limpia;
}

function integrarMultimediaDesdeImagenes(datosCompras, datosImagenes) {
    const listaImagenes = Array.isArray(datosImagenes) ? datosImagenes : [];

    const conteoComprasPorNro = {};
    datosCompras.forEach(item => {
        const nro = normalizarNroFunko(item.nroFunko);
        if (nro) conteoComprasPorNro[nro] = (conteoComprasPorNro[nro] || 0) + 1;
    });

    const porId = new Map();
    const porNroYNombre = new Map();
    const porNro = new Map();

    listaImagenes.forEach(entry => {
        if (!entry || typeof entry !== 'object') return;
        const idNorm = normalizarClaveTexto(entry.id);
        if (idNorm) porId.set(idNorm, entry);

        const nroRaw = normalizarNroFunko(entry.nroFunko);
        const nroNorm = normalizarClaveTexto(nroRaw);
        const nombreNorm = normalizarClaveTexto(entry.nombreFunko);
        if (nroNorm && nombreNorm) {
            porNroYNombre.set(`${nroNorm}|${nombreNorm}`, entry);
        }

        if (nroRaw) {
            if (!porNro.has(nroRaw)) porNro.set(nroRaw, []);
            porNro.get(nroRaw).push(entry);
        }
    });

    datosCompras.forEach(item => {
        const nroRaw = normalizarNroFunko(item.nroFunko);
        const nroNorm = normalizarClaveTexto(nroRaw);
        const personajeNorm = normalizarClaveTexto(item.personaje);
        const idItemNorm = normalizarClaveTexto(item.id);

        let match = null;

        if (idItemNorm && porId.has(idItemNorm)) {
            match = porId.get(idItemNorm);
        } else if (nroNorm && personajeNorm) {
            match = porId.get(`${nroNorm}_${personajeNorm}`) || porNroYNombre.get(`${nroNorm}|${personajeNorm}`) || null;
        }

        if (!match && nroRaw && porNro.has(nroRaw)) {
            const candidatos = porNro.get(nroRaw);
            if (candidatos.length === 1 && conteoComprasPorNro[nroRaw] === 1) {
                match = candidatos[0];
            } else if (personajeNorm) {
                const tokensPersonaje = personajeNorm.split('_').filter(Boolean);
                const coincidencias = candidatos.filter(cand => {
                    const nomCand = normalizarClaveTexto(cand.nombreFunko);
                    if (!nomCand) return false;
                    const tokensCand = nomCand.split('_').filter(Boolean);
                    return tokensCand.some(t => t.length >= 3 && tokensPersonaje.includes(t)) ||
                           personajeNorm.includes(nomCand) ||
                           nomCand.includes(personajeNorm);
                });
                if (coincidencias.length === 1) {
                    match = coincidencias[0];
                }
            }
        }

        if (match && Array.isArray(match.imagenes) && match.imagenes.length > 0) {
            item.foto = match.imagenes.map(normalizarRutaImagen).filter(Boolean);
        } else if (Array.isArray(item.foto) && item.foto.length > 0) {
            item.foto = item.foto.map(normalizarRutaImagen).filter(Boolean);
        } else {
            item.foto = ['imagenes/funkoLogoNOHAYFOTO.jpg'];
        }

        if (match && match.video !== undefined && match.video !== null && String(match.video).trim() !== '') {
            item.video = String(match.video).trim();
        } else if (!item.video) {
            item.video = '#';
        }
    });
}

async function cargarDatos() {
    try {
        const cacheBust = new Date().getTime();
        const [resCompras, resImagenes] = await Promise.all([
            fetch('BBDD/BBDD_comprados.json?t=' + cacheBust),
            fetch('BBDD/BBDD_imagenes_y_videos.json?t=' + cacheBust).catch(() => null)
        ]);

        if (!resCompras.ok) throw new Error("JSON de comprados no encontrado");
        datosCompletos = await resCompras.json();

        let datosImagenes = [];
        if (resImagenes && resImagenes.ok) {
            try {
                datosImagenes = await resImagenes.json();
            } catch (errImg) {
                console.warn("Error al leer BBDD_imagenes_y_videos.json:", errImg);
            }
        }

        integrarMultimediaDesdeImagenes(datosCompletos, datosImagenes);
        
        // Inicializamos los índices de fotos y modo de vista para todos los elementos
        datosCompletos.forEach((_, index) => {
            indicesFotos[index] = 0;
            modosImagenes[index] = 'funko';
        });

        generarBotonesFiltro();
        filtrarTodo();
    } catch (e) { 
        console.error("Error al cargar datos:", e); 
    }
}

function render(items) {
    const grid = document.getElementById('collection-grid');
    const contadorDiv = document.getElementById('contador');
    if (!grid) return;

    // Función auxiliar para formatear valores "-" como "N/A" y escapar para seguridad
    const f = (v) => {
        const val = (v === '-' || v === '' || v === null || v === undefined) ? 'N/A' : v;
        return highlight(esc(val), currentSearchTerm);
    };

    grid.innerHTML = '';
    let totalInv = 0;
    let itemsConPrecio = 0;

    items.forEach(item => {
        // Limpiamos el texto: quitamos '€', cambiamos ',' por '.' y quitamos espacios
        const precioLimpio = String(item.precio ?? '').replace('€','').replace(',','.').trim();
        const p = parseFloat(precioLimpio);
        
        if(!isNaN(p) && p > 0) { 
            totalInv += p; 
            itemsConPrecio++; 
        }
    });

    const promedio = itemsConPrecio > 0 ? (totalInv / itemsConPrecio).toFixed(2) : 0;
    if (contadorDiv) {
        if (esModoSecreto) {
            contadorDiv.innerHTML = `
                <div class="stat-pill pill-count"><span><img src="imagenes/funkoIcon.png" alt="Icono" class="stat-icon"></span><span><b>${items.length}</b></span><span>Funkos</span></div>
                <div class="stat-pill pill-price blur-stat ${statsReveladas ? 'revealed' : ''}"><span>📊</span><span>Media:</span><span><b>${promedio}€</b></span></div>
                <div class="stat-pill pill-total blur-stat ${statsReveladas ? 'revealed' : ''}"><span>💰</span><span>Inversión:</span><span><b>${totalInv.toFixed(2)}€</b></span></div>
            `;
            
            contadorDiv.querySelectorAll('.blur-stat').forEach(pill => {
                pill.onclick = () => {
                    statsReveladas = !statsReveladas;
                    render(items); // Re-renderizamos para sincronizar ambos indicadores
                };
            });
        } else {
            contadorDiv.innerHTML = '';
        }
    }

    items.forEach((item, index) => {
        const realID = datosCompletos.indexOf(item);
        const modoTarjeta = modosImagenes[realID] || 'funko';
        if (!(realID in modosImagenes)) modosImagenes[realID] = modoTarjeta;
        const fotos = obtenerFotosVisibles(item, realID);
        if (!(realID in indicesFotos) || indicesFotos[realID] >= fotos.length || indicesFotos[realID] < 0) {
            indicesFotos[realID] = 0;
        }

        let claseEstado = 'estado-default';
        const estadoLimpio = item.estadoPedido ? item.estadoPedido.toLowerCase().trim() : '';
        if (estadoLimpio === 'recibido') claseEstado = 'estado-recibido';
        else if (estadoLimpio.includes('transito') || estadoLimpio.includes('tránsito')) claseEstado = 'estado-transito';
        else if (estadoLimpio === 'preventa') claseEstado = 'estado-preventa';

        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.realId = realID;
        
        // Lógica específica para el badge de precio (mostrar N/A si es 0)
        const precioBadge = (() => {
            const lp = String(item.precio ?? '').replace('€','').replace(',','.').trim();
            const val = parseFloat(lp);
            return (isNaN(val) || val <= 0 || item.precio === '-') ? 'N/A' : esc(item.precio);
        })();

        // Validar URL de foto
        const rawFoto = fotos[indicesFotos[realID]];
        const safeFotoUrl = getSafeUrl(rawFoto);

        // Validar link de video
        const rawVideo = (item.video && typeof item.video === 'string') ? item.video.trim() : '';
        const esVideoSeguro = rawVideo.startsWith('http');

        card.innerHTML = `
            <div class="card-img-container" style="touch-action: pan-y;">
                <img id="img-${realID}" src="${safeFotoUrl}" onerror="this.onerror=null;this.src='imagenes/funkoLogoNOHAYFOTO.jpg'">
                ${esModoSecreto ? `<div class="price-badge">${precioBadge}</div>` : ''}
                <div class="status-badge ${claseEstado}">${f(item.estadoPedido)}</div>
                <div class="nav-overlay" style="display:${fotos.length > 1 ? 'flex' : 'none'};">
                    <button class="nav-btn prev-btn">❮</button>
                    <button class="nav-btn next-btn">❯</button>
                </div>
                <div class="foto-counter" id="count-${realID}" style="display:${fotos.length > 1 ? 'block' : 'none'}; position:absolute; bottom:8px; right:12px; font-size:0.75rem; background:rgba(0,0,0,0.6); padding:2px 8px; border-radius:10px; color:white;">
                    ${indicesFotos[realID] + 1}/${fotos.length}
                </div>
            </div>
            <div class="card-content">
                <div class="card-img-mode">
                    <button type="button" class="filter-btn card-mode-btn ${modoTarjeta === 'funko' ? 'active' : ''}" data-mode="funko" title="Fotos del Funko" aria-label="Fotos del Funko">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="4" y="2.5" width="16" height="11.5" rx="4" />
                            <circle cx="9" cy="8.5" r="1.4" fill="currentColor" stroke="none" />
                            <circle cx="15" cy="8.5" r="1.4" fill="currentColor" stroke="none" />
                            <path d="M8.5 14v5.5a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V14" />
                            <path d="M12 17.5v3" />
                        </svg>
                    </button>
                    <button type="button" class="filter-btn card-mode-btn ${modoTarjeta === 'caja' ? 'active' : ''}" data-mode="caja" title="Fotos de la Caja" aria-label="Fotos de la Caja">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="4.5" y="2.5" width="15" height="19" rx="2" />
                            <rect x="7" y="7.5" width="10" height="11.5" rx="1" />
                            <path d="M4.5 5.5h15" />
                        </svg>
                    </button>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px;">
                    <div style="display:flex; flex-direction:column;">
                        <span class="category-tag">${f(item.franquicia)}</span>
                        <span class="tvshow-tag">${f(item.tvShow)}</span>
                    </div>
                    <span class="nro-funko-tag">#${f(item.nroFunko)}</span>
                </div>
                <h3>${f(item.personaje)}</h3>
                <div class="btn-group">
                    <button class="btn-detail btn-detail-trigger">📋 Detalles</button>
                    ${esVideoSeguro ? `<a href="${esc(rawVideo)}" target="_blank" rel="noopener noreferrer" class="btn-video">▶ Video</a>` : '<span></span>'}
                </div>
            </div>`;
        
        const imgCont = card.querySelector('.card-img-container');
        
        imgCont.addEventListener('click', (e) => {
            if (!e.target.classList.contains('nav-btn')) abrirLightbox(realID);
        });

        const btnPrev = card.querySelector('.prev-btn');
        const btnNext = card.querySelector('.next-btn');
        if(btnPrev) btnPrev.onclick = (e) => { e.stopPropagation(); cambiarFoto(realID, 1); };
        if(btnNext) btnNext.onclick = (e) => { e.stopPropagation(); cambiarFoto(realID, -1); };

        card.querySelectorAll('.card-mode-btn').forEach(btn => {
            btn.onclick = () => cambiarModoTarjeta(realID, btn.dataset.mode, card);
        });

        card.querySelector('.btn-detail-trigger').onclick = () => verFichaTecnica(realID);

        // Soporte Táctil en Tarjeta
        imgCont.addEventListener('touchstart', (e) => {
            xDown = e.touches[0].clientX;                                      
            yDown = e.touches[0].clientY;                                      
        }, {passive: true});

        imgCont.addEventListener('touchmove', (e) => {
            if (!xDown || !yDown) return;
            let xDiff = xDown - e.touches[0].clientX;
            let yDiff = yDown - e.touches[0].clientY;

            if (Math.abs(xDiff) > Math.abs(yDiff) && Math.abs(xDiff) > 30) {
                cambiarFoto(realID, xDiff > 0 ? 1 : -1);
                xDown = null; yDown = null;
            }
        }, {passive: true});

        grid.appendChild(card);
    });
}

function verFichaTecnica(id) {
    const item = datosCompletos[id];
    // Función auxiliar para formatear valores "-" como "N/A" y escapar para seguridad
    const f = (v) => {
        const val = (v === '-' || v === '' || v === null || v === undefined) ? 'N/A' : v;
        return highlight(esc(val), currentSearchTerm);
    };
    const sub = item.subtienda && item.subtienda !== '-' ? ` (${f(item.subtienda)})` : '';
    const cartonEn = item.cartonEn ?? item['Cartón en...'] ?? item['Carton en...'];
    const blisterEn = item.blisterEn ?? item['Blister en...'] ?? item['Blister en...'];
    const waveStyle = (item.fullWave === 'Si' || item.fullWave === 'So') ? 'color:#6ee7b7; font-weight:800;' : '';
    
    // Si tvShow es igual a franquicia, mostramos "TV Show" para evitar repetición
    const tvShowDisplay = (item.tvShow === item.franquicia) ? "TV Show" : f(item.tvShow);
    
    document.getElementById('modal-body').innerHTML = `
        <h2 style="margin:0 0 5px; color:white;">${f(item.personaje)}</h2>
        <p style="color:var(--primary); font-weight:bold; margin-bottom:20px;">${f(item.franquicia)} · ${f(item.linea)} · ${tvShowDisplay}</p>
        <div class="modal-info-grid">
            <div class="info-item">Fecha Compra<b>${f(item.fecha)}</b></div>
            <div class="info-item">Lanzamiento<b>${f(item.fechaLanzamiento)}</b></div>
            <div class="info-item">Nº Serie<b>${f(item.nroSerie)}</b></div>
            <div class="info-item">Tienda<b>${f(item.compradoEn)}${sub}</b></div>
            ${esModoSecreto ? `<div class="info-item">Gastos Envío<b>${f(item.gastosEnvio)}</b></div>` : ''}
            <div class="info-item">Full Wave<b style="${waveStyle}">${f(item.fullWave)}</b></div>
            <div class="info-item">Estado Pieza<b>${f(item.estado)}</b></div>
            <div class="info-item">Cartón en<b>${f(cartonEn)}</b></div>
            <div class="info-item">Blister en<b>${f(blisterEn)}</b></div>
        </div>
        <div class="notes-box" style="margin-top: 15px; border-left-color: #a855f7;"><strong>✨ Especial:</strong><br>${f(item.caracteristicasEspeciales) === 'N/A' ? 'Sin características especiales.' : f(item.caracteristicasEspeciales)}</div>
        <div class="notes-box" style="margin-top: 15px; border-left-color: #eab308;"><strong>📦 Estado Caja:</strong><br>${f(item.estadoCaja) === 'N/A' ? 'Sin detalles del estado.' : f(item.estadoCaja)}</div>
        <div class="notes-box"><strong>📝 Notas:</strong><br>${f(item.notas) === 'N/A' ? 'Sin notas.' : f(item.notas)}</div>
    `;
    document.getElementById('infoModal').style.display = 'flex';
    
    // Añadimos una entrada al historial para capturar el botón atrás del móvil
    history.pushState({ modal: true }, "");
}

function obtenerFotosVisibles(item, realID) {
    const modo = (realID !== undefined && modosImagenes[realID]) ? modosImagenes[realID] : 'funko';
    const fotosTotales = (Array.isArray(item.foto) && item.foto.length > 0)
        ? item.foto
        : ['imagenes/funkoLogoNOHAYFOTO.jpg'];

    const soloPlaceholder = fotosTotales.length === 1 && fotosTotales[0].includes('funkoLogoNOHAYFOTO');
    if (soloPlaceholder) {
        return fotosTotales;
    }

    if (modo === 'caja') {
        const fotosCaja = fotosTotales.length > 4 ? fotosTotales.slice(-6) : [];
        return fotosCaja.length > 0 ? fotosCaja : ['imagenes/funkoLogoNOHAYFOTO.jpg'];
    }

    const fotosFunko = fotosTotales.slice(0, 4);
    return fotosFunko.length > 0 ? fotosFunko : ['imagenes/funkoLogoNOHAYFOTO.jpg'];
}

function cambiarModoTarjeta(realID, modo, card) {
    const item = datosCompletos[realID];
    if (!item) return;

    const nuevoModo = (modo === 'caja') ? 'caja' : 'funko';
    if ((modosImagenes[realID] || 'funko') === nuevoModo) return;

    modosImagenes[realID] = nuevoModo;
    indicesFotos[realID] = 0;

    card.querySelectorAll('.card-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === nuevoModo);
    });

    const fotos = obtenerFotosVisibles(item, realID);
    const imgElement = document.getElementById(`img-${realID}`);
    const navOverlay = card.querySelector('.nav-overlay');
    const countElement = document.getElementById(`count-${realID}`);

    if (navOverlay) {
        navOverlay.style.display = fotos.length > 1 ? 'flex' : 'none';
    }
    if (countElement) {
        countElement.style.display = fotos.length > 1 ? 'block' : 'none';
        countElement.innerText = `1/${fotos.length}`;
    }

    if (imgElement) {
        imgElement.classList.add('img-changing');
        setTimeout(() => {
            imgElement.src = getSafeRawUrl(fotos[0]);
            const finalizar = () => imgElement.classList.remove('img-changing');
            if (imgElement.complete) finalizar();
            else imgElement.onload = finalizar;
            setTimeout(finalizar, 400);
        }, 120);
    }
}

function cambiarFoto(id, dir) {
    const item = datosCompletos[id];
    if (!item) return;
    const fotos = obtenerFotosVisibles(item, id);
    if (fotos.length <= 1) return;

    const imgElement = document.getElementById(`img-${id}`);
    const lbImgElement = document.getElementById('img-ampliada');
    const isThisIdOpenInLightbox = (idAbiertoLightbox === id);
    
    // Identificamos qué imágenes debemos actualizar y animar
    const targets = [];
    if (imgElement) targets.push(imgElement);
    if (isThisIdOpenInLightbox && lbImgElement) targets.push(lbImgElement);

    if (targets.length > 0) {
        targets.forEach(t => t.classList.add('img-changing'));
        
        setTimeout(() => {
            indicesFotos[id] = (indicesFotos[id] + dir + fotos.length) % fotos.length;
            const nuevaSrc = getSafeRawUrl(fotos[indicesFotos[id]]);
            
            targets.forEach(target => {
                target.src = nuevaSrc;
                
                const finalizarAnimacion = () => target.classList.remove('img-changing');
                
                if (target.complete) {
                    finalizarAnimacion();
                } else {
                    target.onload = finalizarAnimacion;
                }
                // Seguridad por si falla el evento
                setTimeout(finalizarAnimacion, 400);
            });

            const countElement = document.getElementById(`count-${id}`);
            if (countElement) countElement.innerText = `${indicesFotos[id] + 1}/${fotos.length}`;
        }, 150);
    }
}

function abrirLightbox(id) {
    idAbiertoLightbox = id;
    const item = datosCompletos[id];
    const fotos = obtenerFotosVisibles(item, id);
    if (!(id in indicesFotos) || indicesFotos[id] >= fotos.length || indicesFotos[id] < 0) {
        indicesFotos[id] = 0;
    }
    const imgAmpliada = document.getElementById('img-ampliada');
    imgAmpliada.src = getSafeRawUrl(fotos[indicesFotos[id]]);
    imgAmpliada.classList.remove('img-changing');
    document.getElementById('lightbox').style.display = 'flex';
    
    // Añadimos una entrada al historial para capturar el botón atrás del móvil
    history.pushState({ lightbox: true }, "");
}

function cerrarLightbox() { 
    if (idAbiertoLightbox === null) return;
    
    document.getElementById('lightbox').style.display = 'none'; 
    idAbiertoLightbox = null; 
    
    // Si el cierre es manual (click en X o fuera), volvemos atrás en el historial para limpiarlo
    if (history.state && history.state.lightbox) {
        history.back();
    }
}

// Escuchador para detectar cuando el usuario pulsa el botón "Atrás" del móvil
window.addEventListener('popstate', (event) => {
    if (idAbiertoLightbox !== null) {
        // Cerramos el lightbox visualmente
        document.getElementById('lightbox').style.display = 'none';
        idAbiertoLightbox = null;
    }
    
    // Cerramos el modal de detalles si está abierto
    const modal = document.getElementById('infoModal');
    if (modal && modal.style.display === 'flex') {
        modal.style.display = 'none';
    }
});

function cerrarModal() { 
    const modal = document.getElementById('infoModal');
    if (modal.style.display === 'none') return;

    modal.style.display = 'none'; 
    
    // Si el cierre es manual, volvemos atrás en el historial para limpiarlo
    if (history.state && history.state.modal) {
        history.back();
    }
}

function filterByCategory(cat, btn) {
    document.querySelectorAll('#filter-container .filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    categoriaActual = cat;
    filtrarTodo();
}

function filterByStatus(status, btn) {
    document.querySelectorAll('#status-filter-container .filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    filtroEstadoActual = status;
    filtrarTodo();
}

function generarBotonesFiltro() {
    const container = document.getElementById('filter-container');
    const btnTodos = document.getElementById('btn-todos');
    
    if (btnTodos) {
        btnTodos.onclick = (e) => filterByCategory('todos', e.target);
    }

    const franquicias = [...new Set(datosCompletos.map(i => i.franquicia))].filter(Boolean).sort();
    franquicias.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = 'filter-btn';
        btn.innerText = cat;
        btn.onclick = (e) => filterByCategory(cat, e.target);
        container.appendChild(btn);
    });
}

function filtrarTodo() {
    const searchInput = document.getElementById('search-bar');
    const searchVal = searchInput.value.toLowerCase().trim();
    currentSearchTerm = searchInput.value.trim();

    const filtrados = datosCompletos.filter(item => {
        const matchesCat = (categoriaActual === 'todos' || String(item.franquicia) === categoriaActual);
        
        // Lógica de estado: normalizamos para comparar
        const estadoItem = item.estadoPedido ? item.estadoPedido.toLowerCase().trim() : '';
        const estadoFiltro = filtroEstadoActual.toLowerCase().trim();
        
        let matchesStatus = (filtroEstadoActual === 'todos');
        if (!matchesStatus) {
            if (estadoFiltro === 'en tránsito') {
                matchesStatus = estadoItem.includes('transito') || estadoItem.includes('tránsito');
            } else {
                matchesStatus = (estadoItem === estadoFiltro);
            }
        }

        // Búsqueda en TODOS los campos del objeto
        const matchesText = Object.values(item).some(val => 
            val !== null && val !== undefined && 
            String(val).toLowerCase().includes(searchVal)
        );
        
        return matchesCat && matchesStatus && matchesText;
    });
    render(filtrados);
}

window.resetearFiltros = () => {
    document.getElementById('search-bar').value = '';
    currentSearchTerm = '';
    filterByCategory('todos', document.getElementById('btn-todos'));
    filterByStatus('todos', document.getElementById('btn-status-todos'));
};

window.onclick = (e) => {
    if(e.target.id === 'infoModal') cerrarModal();
    if(e.target.id === 'lightbox') cerrarLightbox();
};

const lb = document.getElementById('lightbox');
lb.addEventListener('touchstart', (e) => { xDown = e.touches[0].clientX; }, {passive: true});
lb.addEventListener('touchmove', (e) => {
    if (xDown === null || idAbiertoLightbox === null) return;
    let xDiff = xDown - e.touches[0].clientX;
    if (Math.abs(xDiff) > 50) {
        cambiarFoto(idAbiertoLightbox, xDiff > 0 ? 1 : -1);
        xDown = null;
    }
}, {passive: true});

window.cambiarFotoLightbox = (dir) => { if(idAbiertoLightbox !== null) cambiarFoto(idAbiertoLightbox, dir); };
