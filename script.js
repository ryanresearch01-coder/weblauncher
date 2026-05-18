// Default State Structure
const defaultState = {
    settings: {
        theme: 'neon',
        bgType: 'solid',
        bgValue: '#0f172a',
        iconSize: 'medium',
        showLabels: true,
        showCategories: true,
        openInNewTab: false
    },
    categories: [],
    folders: [],
    shortcuts: []
};

// State Management
let state = JSON.parse(localStorage.getItem('webDrawerV2')) || defaultState;
let dragSrcEl = null;
let dragType = null;
let radialTarget = null; // { id, type }

// DOM Elements
const els = {
    appBackground: document.getElementById('app-background'),
    core: document.getElementById('the-core'),
    coreHandle: document.querySelector('.core-handle'),
    coreExpanded: document.querySelector('.core-expanded-content'),
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search'),
    settingsBtn: document.getElementById('settings-btn'),
    
    favoritesSection: document.getElementById('favorites-section'),
    favoritesGrid: document.getElementById('favorites-grid'),
    categoriesContainer: document.getElementById('categories-container'),
    emptyState: document.getElementById('empty-state'),
    
    radialMenu: document.getElementById('radial-menu'),
    radialEdit: document.getElementById('radial-edit'),
    radialDelete: document.getElementById('radial-delete'),
    
    itemModal: document.getElementById('item-modal'),
    itemForm: document.getElementById('item-form'),
    itemTypeSelector: document.getElementById('item-type-selector'),
    typeBtns: document.querySelectorAll('.type-btn'),
    iconTypeSelect: document.getElementById('icon-type-select'),
    iconValueInput: document.getElementById('item-icon-value'),
    iconFileInput: document.getElementById('item-icon-file'),
    iconPreview: document.getElementById('icon-preview'),
    itemParentSelect: document.getElementById('item-parent'),
    
    folderViewModal: document.getElementById('folder-view-modal'),
    folderViewTitle: document.getElementById('folder-view-title'),
    folderViewIcon: document.getElementById('folder-view-icon'),
    folderItemsGrid: document.getElementById('folder-items-grid'),
    folderEmptyState: document.getElementById('folder-empty-state'),
    
    settingsModal: document.getElementById('settings-modal'),
    toast: document.getElementById('toast'),
    confirmDialog: document.getElementById('confirm-dialog')
};

const generateId = () => '_' + Math.random().toString(36).substr(2, 9);

function saveState() {
    localStorage.setItem('webDrawerV2', JSON.stringify(state));
    applySettings();
    renderAll();
}

function init() {
    applySettings();
    renderAll();
    setupEventListeners();
    
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('service-worker.js').catch(err => console.log('SW setup failed:', err));
    }
}

// --- The Core Logic ---
let isCoreExpanded = false;

function toggleCore() {
    isCoreExpanded = !isCoreExpanded;
    if (isCoreExpanded) {
        els.core.classList.remove('core-collapsed');
        els.core.classList.add('core-expanded');
        els.coreHandle.classList.add('hidden');
        setTimeout(() => {
            els.coreExpanded.classList.remove('hidden');
            els.searchInput.focus();
        }, 300); // Wait for physical expansion
    } else {
        els.coreExpanded.classList.add('hidden');
        els.core.classList.remove('core-expanded');
        els.core.classList.add('core-collapsed');
        setTimeout(() => els.coreHandle.classList.remove('hidden'), 200);
        els.searchInput.value = ''; // clear search on close
        renderAll();
    }
}

els.coreHandle.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCore();
});

// Close Core if clicked outside
document.addEventListener('click', (e) => {
    if (isCoreExpanded && !els.core.contains(e.target) && !e.target.closest('.modal-overlay') && !e.target.closest('#radial-menu')) {
        toggleCore();
    }
    
    // Also close radial menu if clicked outside
    if (!els.radialMenu.classList.contains('hidden') && !e.target.closest('#radial-menu')) {
        hideRadialMenu();
    }
});

// --- Radial Menu Logic ---
function showRadialMenu(x, y, id, type) {
    radialTarget = { id, type };
    
    els.radialMenu.style.left = `${x}px`;
    els.radialMenu.style.top = `${y}px`;
    els.radialMenu.classList.remove('hidden');
    
    // Position items in a circle
    const items = els.radialMenu.querySelectorAll('.radial-item');
    const radius = 60;
    // We only have 2 buttons right now (Edit, Delete). Let's put them on left/right or top/bottom.
    // Angle math:
    const angles = [180, 0]; // Left, Right
    
    items.forEach((item, index) => {
        const angle = angles[index] * (Math.PI / 180);
        const itemX = Math.cos(angle) * radius;
        const itemY = Math.sin(angle) * radius;
        
        // Wait a tiny bit for display block to register before animating
        setTimeout(() => {
            item.style.transform = `translate(calc(-50% + ${itemX}px), calc(-50% + ${itemY}px)) scale(1)`;
        }, 10);
    });
}

function hideRadialMenu() {
    const items = els.radialMenu.querySelectorAll('.radial-item');
    items.forEach(item => {
        item.style.transform = `translate(-50%, -50%) scale(0)`;
    });
    setTimeout(() => {
        els.radialMenu.classList.add('hidden');
        radialTarget = null;
    }, 300);
}

els.radialEdit.addEventListener('click', () => {
    if (radialTarget) openEditModal(radialTarget.id, radialTarget.type);
    hideRadialMenu();
});

els.radialDelete.addEventListener('click', () => {
    if (radialTarget) handleDeleteItem(radialTarget.id, radialTarget.type);
    hideRadialMenu();
});

function attachContextListeners(el, id, type) {
    let timer;
    el.addEventListener('touchstart', (e) => {
        timer = setTimeout(() => {
            const touch = e.touches[0];
            showRadialMenu(touch.clientX, touch.clientY, id, type);
        }, 500); // 500ms long press
    });
    el.addEventListener('touchend', () => clearTimeout(timer));
    el.addEventListener('touchmove', () => clearTimeout(timer));
    
    el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showRadialMenu(e.clientX, e.clientY, id, type);
    });
}


// --- Rendering ---
function renderAll() {
    renderFavorites();
    renderCategoriesAndItems();
    updateEmptyState();
}

function updateEmptyState() {
    const hasItems = state.shortcuts.length > 0 || state.categories.length > 0 || state.folders.length > 0;
    const isSearching = els.searchInput.value.trim() !== '';
    if (!hasItems && !isSearching) {
        els.emptyState.classList.remove('hidden');
        els.categoriesContainer.classList.add('hidden');
    } else {
        els.emptyState.classList.add('hidden');
        els.categoriesContainer.classList.remove('hidden');
    }
}

function renderFavorites() {
    const favorites = state.shortcuts.filter(s => s.favorite).sort((a, b) => (a.order || 0) - (b.order || 0));
    if (favorites.length === 0) {
        els.favoritesSection.classList.add('hidden');
        return;
    }
    
    els.favoritesSection.classList.remove('hidden');
    els.favoritesGrid.innerHTML = '';
    
    favorites.forEach(shortcut => {
        if (!isMatch(shortcut, els.searchInput.value)) return;
        els.favoritesGrid.appendChild(createShortcutEl(shortcut));
    });
}

function renderCategoriesAndItems() {
    els.categoriesContainer.innerHTML = '';
    const searchTerm = els.searchInput.value.trim();
    
    if (!state.settings.showCategories || searchTerm) {
        const grid = document.createElement('div');
        grid.className = 'spatial-grid sortable-list';
        
        state.folders.forEach(f => { if (isMatch(f, searchTerm)) grid.appendChild(createFolderEl(f)); });
        state.shortcuts.forEach(s => { if (isMatch(s, searchTerm)) grid.appendChild(createShortcutEl(s)); });
        
        els.categoriesContainer.appendChild(grid);
        return;
    }

    const sortedCats = [...state.categories].sort((a, b) => (a.order || 0) - (b.order || 0));
    const homeShortcuts = state.shortcuts.filter(s => !s.categoryId && !s.folderId).sort((a, b) => (a.order || 0) - (b.order || 0));
    const homeFolders = state.folders.filter(f => !f.categoryId).sort((a, b) => (a.order || 0) - (b.order || 0));
    
    if (homeShortcuts.length > 0 || homeFolders.length > 0) {
        const homeWrapper = document.createElement('div');
        homeWrapper.className = 'bento-box';
        homeWrapper.innerHTML = `<div class="bento-header"><span class="material-symbols-rounded">public</span> Root Sector</div>`;
        const grid = document.createElement('div');
        grid.className = 'spatial-grid sortable-list';
        grid.dataset.categoryId = '';
        
        homeFolders.forEach(f => grid.appendChild(createFolderEl(f)));
        homeShortcuts.forEach(s => grid.appendChild(createShortcutEl(s)));
        
        homeWrapper.appendChild(grid);
        els.categoriesContainer.appendChild(homeWrapper);
    }
    
    sortedCats.forEach(cat => {
        const catShortcuts = state.shortcuts.filter(s => s.categoryId === cat.id && !s.folderId).sort((a, b) => (a.order || 0) - (b.order || 0));
        const catFolders = state.folders.filter(f => f.categoryId === cat.id).sort((a, b) => (a.order || 0) - (b.order || 0));
        
        const wrapper = document.createElement('div');
        wrapper.className = 'bento-box';
        wrapper.dataset.id = cat.id;
        
        attachContextListeners(wrapper, cat.id, 'category');

        const iconHtml = cat.iconType === 'emoji' ? cat.icon : 
                         cat.iconType === 'text' ? `<span class="text-icon">${cat.icon}</span>` : 
                         `<img src="${cat.icon}" alt="">`;

        wrapper.innerHTML = `
            <div class="bento-header" style="color: ${cat.color || 'var(--primary)'}">
                ${iconHtml} ${cat.name}
            </div>
        `;
        
        const grid = document.createElement('div');
        grid.className = 'spatial-grid sortable-list';
        grid.dataset.categoryId = cat.id;
        
        catFolders.forEach(f => grid.appendChild(createFolderEl(f)));
        catShortcuts.forEach(s => grid.appendChild(createShortcutEl(s)));
        
        wrapper.appendChild(grid);
        els.categoriesContainer.appendChild(wrapper);
    });
}

function createShortcutEl(shortcut) {
    const el = document.createElement('div');
    el.className = 'app-item shortcut-item';
    el.dataset.id = shortcut.id;
    el.dataset.type = 'shortcut';
    el.draggable = true;
    el.title = shortcut.notes || shortcut.name;

    el.addEventListener('dragstart', handleDragStart);
    el.addEventListener('dragover', handleDragOver);
    el.addEventListener('drop', handleDrop);
    el.addEventListener('dragend', handleDragEnd);
    
    attachContextListeners(el, shortcut.id, 'shortcut');

    let iconHtml = '';
    if (shortcut.iconType === 'emoji') iconHtml = shortcut.icon;
    else if (shortcut.iconType === 'text') iconHtml = `<span class="text-icon">${shortcut.icon}</span>`;
    else iconHtml = `<img src="${shortcut.icon}" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🌐</text></svg>'">`;

    el.innerHTML = `
        <div class="app-icon" style="background-color: ${shortcut.color || 'rgba(0,0,0,0.5)'}" onclick="openUrl('${shortcut.url}', '${shortcut.openMode}')">
            ${iconHtml}
        </div>
        <div class="app-label">${shortcut.name}</div>
    `;

    return el;
}

function createFolderEl(folder) {
    const el = document.createElement('div');
    el.className = 'app-item folder-item';
    el.dataset.id = folder.id;
    el.dataset.type = 'folder';
    el.draggable = true;

    el.addEventListener('dragstart', handleDragStart);
    el.addEventListener('dragover', handleDragOver);
    el.addEventListener('drop', handleDrop);
    el.addEventListener('dragend', handleDragEnd);
    
    attachContextListeners(el, folder.id, 'folder');

    const innerItems = state.shortcuts.filter(s => s.folderId === folder.id).sort((a, b) => (a.order || 0) - (b.order || 0)).slice(0, 4);
    
    let iconContent = '';
    if (folder.iconType === 'emoji' || folder.iconType === 'text' || folder.iconType === 'image') {
        let ih = folder.iconType === 'emoji' ? folder.icon : 
                 folder.iconType === 'text' ? `<span class="text-icon">${folder.icon}</span>` : `<img src="${folder.icon}" alt="">`;
        iconContent = `<div class="app-icon" style="background-color: ${folder.color || 'rgba(0,0,0,0.5)'}" onclick="openFolder('${folder.id}')">${ih}</div>`;
    } else {
        let miniGrid = innerItems.map(item => {
            let bg = item.color || 'var(--primary)';
            let img = (item.iconType === 'favicon' || item.iconType === 'image') ? `background-image: url('${item.icon}')` : '';
            return `<div class="folder-mini-icon" style="background-color: ${bg}; ${img}">${item.iconType === 'emoji' ? item.icon : ''}</div>`;
        }).join('');
        iconContent = `<div class="app-icon folder-icon" style="background-color: ${folder.color || 'rgba(0,0,0,0.5)'}" onclick="openFolder('${folder.id}')">${miniGrid}</div>`;
    }

    el.innerHTML = `
        ${iconContent}
        <div class="app-label">${folder.name}</div>
    `;

    return el;
}

// --- Drag & Drop ---
function handleDragStart(e) {
    dragSrcEl = this;
    dragType = 'item';
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', this.dataset.id);
    setTimeout(() => this.classList.add('dragging'), 0);
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragType === 'item' && this.dataset.type === 'folder' && dragSrcEl !== this) {
        this.classList.add('drop-zone');
    }
    return false;
}

function handleDrop(e) {
    e.stopPropagation();
    document.querySelectorAll('.drop-zone').forEach(el => el.classList.remove('drop-zone'));
    
    if (dragSrcEl !== this && dragSrcEl) {
        const srcId = dragSrcEl.dataset.id;
        const targetId = this.dataset.id;
        
        const isSrcShortcut = dragSrcEl.dataset.type === 'shortcut';
        const itemArray = isSrcShortcut ? state.shortcuts : state.folders;
        const srcItem = itemArray.find(i => i.id === srcId);
        
        if (this.dataset.type === 'folder' && isSrcShortcut) {
            srcItem.folderId = targetId;
            srcItem.categoryId = null;
            saveState();
            showToast("Transferred to Sector");
        } else if (this.classList.contains('app-item')) {
            const isTargetShortcut = this.dataset.type === 'shortcut';
            const targetArray = isTargetShortcut ? state.shortcuts : state.folders;
            const tgtItem = targetArray.find(i => i.id === targetId);
            
            if (srcItem && tgtItem && dragSrcEl.dataset.type === this.dataset.type) {
                const tempOrder = srcItem.order || 0;
                srcItem.order = tgtItem.order || 0;
                tgtItem.order = tempOrder;
                
                if (isSrcShortcut && isTargetShortcut) {
                    srcItem.categoryId = tgtItem.categoryId;
                    srcItem.folderId = tgtItem.folderId;
                } else if (!isSrcShortcut && !isTargetShortcut) {
                    srcItem.categoryId = tgtItem.categoryId;
                }
                saveState();
            }
        }
    }
    return false;
}

function handleDragEnd() {
    this.classList.remove('dragging');
    document.querySelectorAll('.drop-zone').forEach(el => el.classList.remove('drop-zone'));
}


// --- Actions & Forms ---
function openUrl(url, mode) {
    if (!url.startsWith('http://') && !url.startsWith('https://')) url = 'https://' + url;
    const finalMode = mode === 'default' ? (state.settings.openInNewTab ? '_blank' : '_self') : mode;
    window.open(url, finalMode);
}

function openFolder(folderId) {
    const folder = state.folders.find(f => f.id === folderId);
    if (!folder) return;
    
    els.folderViewTitle.textContent = folder.name;
    
    let ih = folder.iconType === 'emoji' ? folder.icon : 
             folder.iconType === 'text' ? `<span class="text-icon">${folder.icon}</span>` : 
             (folder.iconType === 'image' ? `<img src="${folder.icon}" style="width:100%;height:100%;object-fit:cover;border-radius:12px;">` : `<span class="material-symbols-rounded">folder</span>`);
    
    els.folderViewIcon.innerHTML = ih;
    els.folderViewIcon.style.backgroundColor = folder.color || 'var(--glass-bg)';
    
    els.folderItemsGrid.innerHTML = '';
    const items = state.shortcuts.filter(s => s.folderId === folderId).sort((a, b) => (a.order || 0) - (b.order || 0));
    
    if (items.length === 0) els.folderEmptyState.classList.remove('hidden');
    else {
        els.folderEmptyState.classList.add('hidden');
        items.forEach(s => els.folderItemsGrid.appendChild(createShortcutEl(s)));
    }
    
    els.folderViewModal.classList.remove('hidden');
}

function setupEventListeners() {
    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', (e) => e.target.closest('.modal-overlay').classList.add('hidden'));
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.classList.add('hidden');
        });
    });

    els.settingsBtn.addEventListener('click', () => {
        toggleCore(); // hide core
        openSettingsModal();
    });

    els.typeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            els.typeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            updateModalFormType(btn.dataset.type);
        });
    });

    els.iconTypeSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        els.iconValueInput.classList.toggle('hidden', val === 'image' || val === 'favicon');
        els.iconFileInput.classList.toggle('hidden', val !== 'image');
        els.iconPreview.classList.add('hidden');
        
        if (val === 'emoji') els.iconValueInput.placeholder = 'Emoji e.g. 🔮';
        if (val === 'text') els.iconValueInput.placeholder = 'Glyph e.g. WD';
        if (val === 'favicon') els.iconValueInput.value = '';
    });

    els.iconFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                els.iconPreview.src = ev.target.result;
                els.iconPreview.classList.remove('hidden');
                els.iconValueInput.value = ev.target.result;
            };
            reader.readAsDataURL(file);
        }
    });

    els.itemForm.addEventListener('submit', handleFormSubmit);

    // Search logic inside Core
    els.searchInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        els.clearSearchBtn.classList.toggle('hidden', !val);
        renderAll();
    });

    els.clearSearchBtn.addEventListener('click', () => {
        els.searchInput.value = '';
        els.clearSearchBtn.classList.add('hidden');
        renderAll();
    });

    // Settings logic
    document.getElementById('setting-bg-type').addEventListener('change', (e) => {
        const val = e.target.value;
        document.getElementById('setting-bg-color').classList.toggle('hidden', val === 'image');
        document.getElementById('setting-bg-image').classList.toggle('hidden', val !== 'image');
    });

    const settingInputs = [
        'setting-theme', 'setting-bg-type', 'setting-bg-color', 
        'setting-size', 'setting-show-labels', 'setting-show-categories', 'setting-new-tab'
    ];
    settingInputs.forEach(id => {
        const el = document.getElementById(id);
        if(el) el.addEventListener('change', saveSettingsFromForm);
    });

    document.getElementById('setting-bg-image').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                state.settings.bgValue = ev.target.result;
                saveState();
            };
            reader.readAsDataURL(file);
        }
    });

    document.getElementById('export-btn').addEventListener('click', () => {
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state));
        const a = document.createElement('a');
        a.href = dataStr;
        a.download = "webdrawer_nexus.json";
        a.click();
    });
    
    document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const imported = JSON.parse(event.target.result);
                if (imported && imported.settings && imported.shortcuts) {
                    state = imported;
                    saveState();
                    els.settingsModal.classList.add('hidden');
                    showToast("Data Injected.");
                }
            } catch (err) { alert("Invalid structure."); }
        };
        reader.readAsText(file);
    });

    document.getElementById('reset-btn').addEventListener('click', () => {
        showConfirm("Format System", "Wipe all nodes and sectors? Irreversible.", () => {
            state = JSON.parse(JSON.stringify(defaultState));
            saveState();
            els.settingsModal.classList.add('hidden');
            showToast("System Formatted.");
        });
    });
}

window.openAddModal = function(type) {
    if (isCoreExpanded) toggleCore();
    els.itemForm.reset();
    document.getElementById('item-id').value = '';
    els.iconPreview.classList.add('hidden');
    document.getElementById('modal-title').textContent = 'Construct Node';
    els.itemTypeSelector.classList.remove('hidden');
    
    els.typeBtns.forEach(b => b.classList.toggle('active', b.dataset.type === type));
    updateModalFormType(type);
    els.itemModal.classList.remove('hidden');
};

function openEditModal(id, type) {
    els.itemForm.reset();
    document.getElementById('item-id').value = id;
    document.getElementById('modal-title').textContent = 'Reconfigure Node';
    els.itemTypeSelector.classList.add('hidden');
    
    let item;
    if (type === 'shortcut') item = state.shortcuts.find(i => i.id === id);
    else if (type === 'category') item = state.categories.find(i => i.id === id);
    else if (type === 'folder') item = state.folders.find(i => i.id === id);
    
    if (!item) return;

    updateModalFormType(type);
    
    document.getElementById('item-name').value = item.name;
    document.getElementById('item-color').value = item.color || '#00f0ff';
    
    els.iconTypeSelect.value = item.iconType || 'emoji';
    els.iconTypeSelect.dispatchEvent(new Event('change'));
    
    if (item.iconType === 'image') {
        els.iconPreview.src = item.icon;
        els.iconPreview.classList.remove('hidden');
        els.iconValueInput.value = item.icon;
    } else {
        els.iconValueInput.value = item.icon || '';
    }

    if (type === 'shortcut') {
        document.getElementById('item-url').value = item.url || '';
        document.getElementById('item-open-mode').value = item.openMode || 'default';
        document.getElementById('item-favorite').checked = item.favorite || false;
        document.getElementById('item-notes').value = item.notes || '';
        
        if (item.folderId) els.itemParentSelect.value = `folder_${item.folderId}`;
        else if (item.categoryId) els.itemParentSelect.value = `cat_${item.categoryId}`;
        else els.itemParentSelect.value = '';
    } else if (type === 'folder') {
        if (item.categoryId) els.itemParentSelect.value = `cat_${item.categoryId}`;
        else els.itemParentSelect.value = '';
    }

    els.itemModal.classList.remove('hidden');
}

function updateModalFormType(type) {
    document.getElementById('item-type').value = type;
    document.querySelectorAll('.shortcut-only').forEach(el => el.classList.toggle('hidden', type !== 'shortcut'));
    document.querySelectorAll('.not-category').forEach(el => el.classList.toggle('hidden', type === 'category'));
    
    const faviconOpt = els.iconTypeSelect.querySelector('option[value="favicon"]');
    if(faviconOpt) faviconOpt.style.display = type === 'shortcut' ? 'block' : 'none';
    if(type !== 'shortcut' && els.iconTypeSelect.value === 'favicon') els.iconTypeSelect.value = 'emoji';

    els.itemParentSelect.innerHTML = '<option value="">Root Layer</option>';
    if (type === 'shortcut') {
        state.categories.forEach(cat => {
            const optgroup = document.createElement('optgroup');
            optgroup.label = `Sector: ${cat.name}`;
            const catOpt = document.createElement('option');
            catOpt.value = `cat_${cat.id}`;
            catOpt.textContent = `↳ Direct link`;
            optgroup.appendChild(catOpt);
            
            state.folders.filter(f => f.categoryId === cat.id).forEach(folder => {
                const fOpt = document.createElement('option');
                fOpt.value = `folder_${folder.id}`;
                fOpt.textContent = `📁 ${folder.name}`;
                optgroup.appendChild(fOpt);
            });
            els.itemParentSelect.appendChild(optgroup);
        });
        state.folders.filter(f => !f.categoryId).forEach(folder => {
            const fOpt = document.createElement('option');
            fOpt.value = `folder_${folder.id}`;
            fOpt.textContent = `📁 ${folder.name}`;
            els.itemParentSelect.appendChild(fOpt);
        });
    } else if (type === 'folder') {
        state.categories.forEach(cat => {
            const opt = document.createElement('option');
            opt.value = `cat_${cat.id}`;
            opt.textContent = cat.name;
            els.itemParentSelect.appendChild(opt);
        });
    }
}

function handleFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('item-id').value;
    const type = document.getElementById('item-type').value;
    const name = document.getElementById('item-name').value.trim();
    
    let iconType = els.iconTypeSelect.value;
    let icon = els.iconValueInput.value;
    
    if (iconType === 'favicon' && type === 'shortcut') {
        const url = document.getElementById('item-url').value;
        try {
            const domain = new URL(url.startsWith('http') ? url : `https://${url}`).origin;
            icon = `${domain}/favicon.ico`;
        } catch(e) { iconType = 'text'; icon = name.substring(0,2).toUpperCase(); }
    }

    const color = document.getElementById('item-color').value;
    const parentVal = els.itemParentSelect.value;
    
    let categoryId = null, folderId = null;
    if (parentVal.startsWith('cat_')) categoryId = parentVal.replace('cat_', '');
    if (parentVal.startsWith('folder_')) folderId = parentVal.replace('folder_', '');

    const newItem = {
        id: id || generateId(), name, icon, iconType, color,
        order: id ? undefined : Date.now()
    };

    if (type === 'shortcut') {
        newItem.url = document.getElementById('item-url').value;
        newItem.openMode = document.getElementById('item-open-mode').value;
        newItem.favorite = document.getElementById('item-favorite').checked;
        newItem.notes = document.getElementById('item-notes').value;
        newItem.categoryId = categoryId;
        newItem.folderId = folderId;
        
        if (id) {
            const index = state.shortcuts.findIndex(i => i.id === id);
            newItem.order = state.shortcuts[index].order;
            state.shortcuts[index] = newItem;
        } else state.shortcuts.push(newItem);
    } else if (type === 'category') {
        if (id) {
            const index = state.categories.findIndex(i => i.id === id);
            newItem.order = state.categories[index].order;
            state.categories[index] = newItem;
        } else state.categories.push(newItem);
    } else if (type === 'folder') {
        newItem.categoryId = categoryId;
        if (id) {
            const index = state.folders.findIndex(i => i.id === id);
            newItem.order = state.folders[index].order;
            state.folders[index] = newItem;
        } else state.folders.push(newItem);
    }

    saveState();
    els.itemModal.classList.add('hidden');
    showToast(`Sequence Initiated.`);
}

function handleDeleteItem(id, type) {
    showConfirm("Purge Node", `Delete ${type}? Irreversible.`, () => {
        if (type === 'shortcut') {
            state.shortcuts = state.shortcuts.filter(i => i.id !== id);
        } else if (type === 'category') {
            state.categories = state.categories.filter(i => i.id !== id);
            state.shortcuts.forEach(s => { if(s.categoryId === id) s.categoryId = null; });
            state.folders.forEach(f => { if(f.categoryId === id) f.categoryId = null; });
        } else if (type === 'folder') {
            state.folders = state.folders.filter(i => i.id !== id);
            const folderItem = state.folders.find(f => f.id === id);
            const parentCatId = folderItem ? folderItem.categoryId : null;
            state.shortcuts.forEach(s => {
                if(s.folderId === id) { s.folderId = null; s.categoryId = parentCatId; }
            });
        }
        saveState();
        showToast("Purged.");
    });
}

function openSettingsModal() {
    document.getElementById('setting-theme').value = state.settings.theme || 'neon';
    document.getElementById('setting-bg-type').value = state.settings.bgType || 'solid';
    document.getElementById('setting-bg-type').dispatchEvent(new Event('change'));
    if(state.settings.bgType === 'solid' || state.settings.bgType === 'gradient') {
        document.getElementById('setting-bg-color').value = state.settings.bgValue;
    }
    document.getElementById('setting-size').value = state.settings.iconSize || 'medium';
    document.getElementById('setting-show-labels').checked = state.settings.showLabels;
    document.getElementById('setting-show-categories').checked = state.settings.showCategories;
    document.getElementById('setting-new-tab').checked = state.settings.openInNewTab;
    
    els.settingsModal.classList.remove('hidden');
}

function saveSettingsFromForm() {
    state.settings.theme = document.getElementById('setting-theme').value;
    const bgType = document.getElementById('setting-bg-type').value;
    state.settings.bgType = bgType;
    if (bgType !== 'image') state.settings.bgValue = document.getElementById('setting-bg-color').value;

    state.settings.iconSize = document.getElementById('setting-size').value;
    state.settings.showLabels = document.getElementById('setting-show-labels').checked;
    state.settings.showCategories = document.getElementById('setting-show-categories').checked;
    state.settings.openInNewTab = document.getElementById('setting-new-tab').checked;
    
    saveState();
}

function applySettings() {
    document.body.className = '';
    document.body.classList.add(`theme-${state.settings.theme || 'neon'}`);
    document.body.classList.add(`size-${state.settings.iconSize || 'medium'}`);
    if (!state.settings.showLabels) document.body.classList.add('hide-labels');
    
    if (state.settings.bgType === 'solid') els.appBackground.style.background = state.settings.bgValue || '#0f172a';
    else if (state.settings.bgType === 'gradient') els.appBackground.style.background = `linear-gradient(135deg, ${state.settings.bgValue}, #000000)`;
    else if (state.settings.bgType === 'image') els.appBackground.style.background = `url(${state.settings.bgValue}) center/cover no-repeat fixed`;
}

// Utilities
function isMatch(item, term) {
    if (!term) return true;
    const searchStr = `${item.name} ${item.url || ''} ${item.notes || ''}`.toLowerCase();
    return searchStr.includes(term.toLowerCase());
}

function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    els.toast.classList.add('show');
    setTimeout(() => {
        els.toast.classList.remove('show');
        setTimeout(() => els.toast.classList.add('hidden'), 300);
    }, 3000);
}

function showConfirm(title, message, onConfirm) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    els.confirmDialog.classList.remove('hidden');
    
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');
    const newOkBtn = okBtn.cloneNode(true);
    const newCancelBtn = cancelBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newOkBtn, okBtn);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
    
    newOkBtn.addEventListener('click', () => { els.confirmDialog.classList.add('hidden'); onConfirm(); });
    newCancelBtn.addEventListener('click', () => els.confirmDialog.classList.add('hidden'));
}

init();
