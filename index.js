import { ALL, UNFILED, VIEWS, SORTS, NAME_LIMIT, byName, readPreferences, readLibrary, folderNameError, filterCards } from './library.js';

const SETTINGS_KEY = 'tavernCharacterFolders';
const PAGE_SIZE = 60;
const getContext = () => globalThis.SillyTavern?.getContext?.();

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function setOptions(select, options, value) {
    const signature = JSON.stringify(options);
    if (select.dataset.options !== signature) {
        select.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
        select.dataset.options = signature;
    }
    select.value = value;
}

function mount() {
    const panel = document.querySelector('#rm_characters_block');
    const nativeList = panel?.querySelector('#rm_print_characters_block');
    const nativeToolbar = panel?.querySelector('#rm_button_bar');
    const context = getContext();
    if (!nativeList || !nativeToolbar || !context?.extensionSettings || panel.querySelector('#tcf-view')) return;

    const controls = element('div', 'tcf-controls');
    controls.innerHTML = `
        <label class="tcf-view" for="tcf-view">
            <span>View</span>
            <select id="tcf-view" class="text_pole"></select>
        </label>
        <section class="tcf-tools" aria-label="Character folders">
            <div class="tcf-folder-tools">
                <label class="tcf-field" for="tcf-folder">
                    <span><i class="fa-solid fa-folder" aria-hidden="true"></i> Folder</span>
                    <select id="tcf-folder" class="text_pole"></select>
                </label>
                <div class="tcf-folder-actions">
                    <button type="button" class="tcf-button" data-action="create"><i class="fa-solid fa-plus" aria-hidden="true"></i> New folder</button>
                    <button type="button" class="tcf-button tcf-icon-button" data-action="rename" aria-label="Rename folder" title="Rename folder"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
                    <button type="button" class="tcf-button tcf-icon-button" data-action="delete" aria-label="Delete folder" title="Delete folder"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
                </div>
            </div>
            <form class="tcf-folder-form" hidden>
                <label class="tcf-field" for="tcf-folder-name">
                    <span>Folder name</span>
                    <input id="tcf-folder-name" class="text_pole" type="text" autocomplete="off" aria-describedby="tcf-folder-error">
                </label>
                <p class="tcf-delete-message" hidden></p>
                <p id="tcf-folder-error" class="tcf-error" role="alert" hidden></p>
                <div class="tcf-form-actions">
                    <button type="button" class="tcf-button" data-action="cancel">Cancel</button>
                    <button type="submit" class="tcf-button tcf-primary"></button>
                </div>
            </form>
            <div class="tcf-filters">
                <label class="tcf-search" for="tcf-search">
                    <span class="tcf-sr-only">Search by name or tag</span>
                    <input id="tcf-search" class="text_pole" type="search" placeholder="Search name or tag" autocomplete="off">
                </label>
                <label for="tcf-sort">
                    <span class="tcf-sr-only">Sort characters</span>
                    <select id="tcf-sort" class="text_pole"></select>
                </label>
            </div>
            <div class="tcf-results-bar">
                <label class="tcf-check"><input id="tcf-favorites" type="checkbox"> Favorites only</label>
                <span class="tcf-count" role="status"></span>
                <button type="button" class="tcf-button" data-action="select" aria-pressed="false">Select cards</button>
            </div>
            <div class="tcf-selection" hidden>
                <div class="tcf-selection-actions">
                    <span class="tcf-selected-count" role="status"></span>
                    <button type="button" class="tcf-button" data-action="select-results">Select all results</button>
                    <button type="button" class="tcf-button" data-action="clear">Clear</button>
                </div>
                <div class="tcf-move">
                    <label for="tcf-destination" class="tcf-sr-only">Move selected cards to</label>
                    <select id="tcf-destination" class="text_pole"></select>
                    <button type="button" class="tcf-button tcf-primary" data-action="move">Move</button>
                </div>
            </div>
            <p class="tcf-feedback" role="status" hidden></p>
        </section>`;

    const results = element('section', 'tcf-results');
    results.setAttribute('aria-label', 'Character card results');
    results.innerHTML = `
        <p class="tcf-empty" hidden></p>
        <ul class="tcf-card-list"></ul>
        <button type="button" class="tcf-button tcf-more" hidden>Show more</button>`;
    nativeToolbar.after(controls);
    nativeList.before(results);

    const find = selector => controls.querySelector(selector);
    const action = name => find(`[data-action="${name}"]`);
    const viewInput = find('#tcf-view');
    const folderInput = find('#tcf-folder');
    const sortInput = find('#tcf-sort');
    const destinationInput = find('#tcf-destination');
    const tools = find('.tcf-tools');
    const form = find('.tcf-folder-form');
    const folderName = find('#tcf-folder-name');
    const formError = find('#tcf-folder-error');
    const feedback = find('.tcf-feedback');
    const list = results.querySelector('.tcf-card-list');
    const empty = results.querySelector('.tcf-empty');
    const more = results.querySelector('.tcf-more');
    const nativeBulkButton = panel.querySelector('#bulkEditButton');
    const selected = new Set();
    const scopes = { folders: ALL, tags: ALL };
    let preferences = readPreferences(context.extensionSettings[SETTINGS_KEY]);
    let library = readLibrary(context);
    let librarySignature = JSON.stringify([library.cards, library.currentAvatar]);
    let filtered = [];
    let limit = PAGE_SIZE;
    let selecting = false;
    let query = '';
    let favoritesOnly = false;
    let folderEdit;
    let refreshTimer;

    folderName.maxLength = NAME_LIMIT;
    setOptions(viewInput, VIEWS, preferences.view);
    setOptions(sortInput, SORTS, preferences.sort);

    function save() {
        const { extensionSettings, saveSettingsDebounced } = getContext();
        extensionSettings[SETTINGS_KEY] = { ...preferences, assignments: Object.fromEntries(preferences.assignments) };
        saveSettingsDebounced();
    }

    function announce(message) {
        feedback.hidden = !message;
        feedback.textContent = message;
    }

    function renderFolders() {
        const { assignments, view } = preferences;
        const custom = view === 'folders';
        const folders = custom ? [...preferences.folders].sort(byName) : library.tagFolders;
        const counts = custom ? new Map() : library.tagCounts;
        let unfiled = library.untagged;
        if (custom) {
            unfiled = 0;
            for (const { avatar } of library.cards) {
                const id = assignments.get(avatar);
                if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
                else unfiled++;
            }
        }

        if (!folders.some(folder => folder.id === scopes[view]) && scopes[view] !== UNFILED) scopes[view] = ALL;
        setOptions(folderInput, [
            [ALL, `All cards (${library.cards.length})`],
            [UNFILED, `${custom ? 'Unfiled' : 'Untagged'} (${unfiled})`],
            ...folders.map(({ id, name }) => [id, `${name} (${counts.get(id) ?? 0})`]),
        ], scopes[view]);
        find('.tcf-folder-actions').hidden = !custom;
        action('rename').hidden = action('delete').hidden = !custom || !scopes[view].startsWith('folder:');
        if (custom) {
            setOptions(destinationInput, [
                ['', 'Move to folder…'], [UNFILED, 'Unfiled'], ...folders.map(({ id, name }) => [id, name]),
            ], destinationInput.value);
        }
    }

    function renderSelection() {
        action('select').hidden = preferences.view !== 'folders';
        action('select').disabled = !selecting && filtered.length === 0;
        action('select').setAttribute('aria-pressed', String(selecting));
        action('select').textContent = selecting ? 'Done' : 'Select cards';
        find('.tcf-selection').hidden = !selecting;
        if (!selecting) return;

        find('.tcf-selected-count').textContent = `${selected.size} selected`;
        action('clear').disabled = selected.size === 0;
        action('select-results').disabled = filtered.every(card => selected.has(card.avatar));
        action('move').disabled = !selected.size || !destinationInput.value;
        for (const checkbox of list.querySelectorAll('input[type="checkbox"]')) checkbox.checked = selected.has(checkbox.dataset.avatar);
    }

    function buildCard(card, index, thumbnail) {
        const row = element('li', 'tcf-card');
        const target = element(selecting ? 'label' : 'button', 'tcf-card-target');
        if (selecting) {
            const checkbox = element('input', 'tcf-card-check');
            checkbox.type = 'checkbox';
            checkbox.id = `tcf-card-check-${index}`;
            checkbox.dataset.avatar = card.avatar;
            checkbox.setAttribute('aria-label', `Select ${card.name}`);
            target.htmlFor = checkbox.id;
            row.append(checkbox);
        } else {
            target.type = 'button';
            target.dataset.avatar = card.avatar;
            if (library.currentAvatar === card.avatar) target.setAttribute('aria-current', 'true');
        }

        if (thumbnail) {
            const image = element('img', 'tcf-avatar');
            image.alt = '';
            image.loading = 'lazy';
            image.decoding = 'async';
            image.src = thumbnail('avatar', card.avatar);
            target.append(image);
        }
        const copy = element('span', 'tcf-card-copy');
        const title = element('span', 'tcf-card-title');
        title.append(element('span', 'tcf-card-name', card.name));
        if (card.favorite) {
            const star = element('i', 'fa-solid fa-star tcf-star');
            star.setAttribute('role', 'img');
            star.setAttribute('aria-label', 'Favorite');
            title.append(star);
        }
        copy.append(title);
        const tags = card.tags.map(tag => tag.name).join(' · ');
        const folder = preferences.view === 'folders' && scopes.folders === ALL
            ? preferences.folders.find(item => item.id === preferences.assignments.get(card.avatar))?.name : '';
        const subtitle = [folder, tags].filter(Boolean).join(' / ');
        if (subtitle) {
            const metadata = element('span', 'tcf-card-meta', subtitle);
            metadata.title = subtitle;
            copy.append(metadata);
        }
        target.append(copy);
        row.append(target);
        return row;
    }

    function renderResults(reset = false) {
        if (reset) {
            limit = PAGE_SIZE;
            results.scrollTop = 0;
        }
        const focused = list.contains(document.activeElement) ? document.activeElement.dataset.avatar : undefined;
        filtered = filterCards(library.cards, { ...preferences, scope: scopes[preferences.view], query, favoritesOnly });
        const count = filtered.length;
        const shown = filtered.slice(0, limit);
        find('.tcf-count').textContent = `${count} ${count === 1 ? 'card' : 'cards'}`;
        const thumbnail = getContext()?.getThumbnailUrl;
        list.replaceChildren(...shown.map((card, index) => buildCard(card, index, thumbnail)));
        empty.hidden = count > 0;
        if (!count) {
            if (query.trim() || favoritesOnly) empty.textContent = 'No matching cards. Try clearing search or Favorites only.';
            else if (!library.cards.length) empty.textContent = 'Create or import a character to start your library.';
            else if (preferences.view === 'folders') empty.textContent = 'This folder is empty. Open All cards and use Select cards to move characters here.';
            else empty.textContent = 'No cards in this folder.';
        }
        more.hidden = count <= limit;
        if (!more.hidden) more.textContent = `Show ${Math.min(PAGE_SIZE, count - limit)} more (${shown.length} of ${count} shown)`;
        renderSelection();
        if (focused) [...list.querySelectorAll('[data-avatar]')].find(node => node.dataset.avatar === focused)?.focus({ preventScroll: true });
    }

    function hasNativeOverlay() {
        return nativeList.classList.contains('group_overlay_mode_select')
            || Boolean(nativeBulkButton?.classList.contains('bulk_edit_overlay_active'))
            || nativeBulkButton?.getAttribute('aria-pressed') === 'true';
    }

    function renderView(reset = false) {
        const nativeMode = hasNativeOverlay();
        const active = preferences.view !== 'default' && !nativeMode;
        panel.classList.toggle('tcf-active', active);
        viewInput.closest('label').hidden = nativeMode;
        tools.hidden = results.hidden = !active;
        if (!active) return;
        renderFolders();
        renderResults(reset);
    }

    function refreshLibrary() {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            const next = readLibrary(getContext());
            const signature = JSON.stringify([next.cards, next.currentAvatar]);
            const wasActive = panel.classList.contains('tcf-active');
            const nativeMode = hasNativeOverlay();
            const willBeActive = preferences.view !== 'default' && !nativeMode;
            if (signature === librarySignature && wasActive === willBeActive && viewInput.closest('label').hidden === nativeMode) return;
            library = next;
            librarySignature = signature;
            const available = new Set(library.cards.map(card => card.avatar));
            for (const avatar of selected) if (!available.has(avatar)) selected.delete(avatar);
            renderView();
        }, 30);
    }

    function closeFolderForm(restoreFocus = false) {
        const trigger = folderEdit?.trigger;
        folderEdit = undefined;
        form.hidden = true;
        if (restoreFocus) (trigger?.hidden ? folderInput : trigger)?.focus();
    }

    function editFolder(kind) {
        const folder = preferences.folders.find(item => item.id === scopes.folders);
        if (kind !== 'create' && !folder) return;
        folderEdit = { kind, folder, trigger: action(kind) };
        const deleting = kind === 'delete';
        folderName.closest('label').hidden = deleting;
        folderName.value = kind === 'rename' ? folder.name : '';
        folderName.removeAttribute('aria-invalid');
        formError.hidden = true;
        const warning = find('.tcf-delete-message');
        warning.hidden = !deleting;
        if (deleting) warning.textContent = `Delete “${folder.name}”? Its cards will move to Unfiled.`;
        form.querySelector('[type="submit"]').textContent = { create: 'Create folder', rename: 'Save name', delete: 'Delete folder' }[kind];
        form.hidden = false;
        if (deleting) action('cancel').focus();
        else {
            folderName.focus();
            folderName.select();
        }
    }

    function resetSelection() {
        selecting = false;
        selected.clear();
        destinationInput.value = '';
    }

    function moveSelection() {
        const destination = destinationInput.value;
        const folder = preferences.folders.find(item => item.id === destination);
        if ((!folder && destination !== UNFILED) || !selected.size) return;
        let changed = 0;
        for (const { avatar } of library.cards) {
            if (!selected.has(avatar) || (preferences.assignments.get(avatar) ?? UNFILED) === destination) continue;
            if (folder) preferences.assignments.set(avatar, folder.id);
            else preferences.assignments.delete(avatar);
            changed++;
        }
        if (changed) save();
        resetSelection();
        renderView();
        const name = folder?.name ?? 'Unfiled';
        announce(changed ? `Moved ${changed} ${changed === 1 ? 'card' : 'cards'} to ${name}.` : `The selected cards are already in ${name}.`);
        (action('select').disabled ? folderInput : action('select')).focus();
    }

    viewInput.addEventListener('change', () => {
        preferences.view = viewInput.value;
        resetSelection();
        closeFolderForm();
        announce('');
        save();
        renderView(true);
    });

    folderInput.addEventListener('change', () => {
        scopes[preferences.view] = folderInput.value;
        resetSelection();
        closeFolderForm();
        announce('');
        renderView(true);
    });

    sortInput.addEventListener('change', () => {
        preferences.sort = sortInput.value;
        save();
        renderResults(true);
    });

    find('#tcf-search').addEventListener('input', event => {
        query = event.target.value;
        renderResults(true);
    });

    find('#tcf-favorites').addEventListener('change', event => {
        favoritesOnly = event.target.checked;
        renderResults(true);
    });

    action('create').addEventListener('click', () => editFolder('create'));
    action('rename').addEventListener('click', () => editFolder('rename'));
    action('delete').addEventListener('click', () => editFolder('delete'));
    action('cancel').addEventListener('click', () => closeFolderForm(true));
    form.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        closeFolderForm(true);
    });

    form.addEventListener('submit', event => {
        event.preventDefault();
        if (!folderEdit) return;
        const { kind, folder } = folderEdit;
        const name = folderName.value.trim();
        const error = kind === 'delete' ? '' : folderNameError(name, preferences.folders, kind === 'rename' ? folder.id : undefined);
        if (error) {
            formError.hidden = false;
            formError.textContent = error;
            folderName.setAttribute('aria-invalid', 'true');
            folderName.focus();
            return;
        }
        if (kind === 'create') {
            const id = `folder:${globalThis.crypto.randomUUID?.() ?? `${Date.now()}-${globalThis.crypto.getRandomValues(new Uint32Array(1))[0]}`}`;
            preferences.folders.push({ id, name });
            scopes.folders = id;
        } else if (kind === 'rename') {
            folder.name = name;
        } else {
            preferences.folders = preferences.folders.filter(item => item.id !== folder.id);
            for (const [avatar, id] of preferences.assignments) if (id === folder.id) preferences.assignments.delete(avatar);
            scopes.folders = ALL;
        }
        resetSelection();
        closeFolderForm();
        save();
        renderView(true);
        folderInput.focus();
        announce({ create: 'Folder created.', rename: 'Folder renamed.', delete: 'Folder deleted.' }[kind]);
    });

    action('select').addEventListener('click', () => {
        if (selecting) resetSelection();
        else selecting = true;
        announce('');
        renderResults();
    });
    action('select-results').addEventListener('click', () => {
        for (const { avatar } of filtered) selected.add(avatar);
        renderSelection();
        destinationInput.focus();
    });
    action('clear').addEventListener('click', () => {
        selected.clear();
        renderSelection();
        (action('select-results').disabled ? action('select') : action('select-results')).focus();
    });
    destinationInput.addEventListener('change', renderSelection);
    action('move').addEventListener('click', moveSelection);

    list.addEventListener('change', event => {
        const checkbox = event.target.closest('.tcf-card-check');
        if (!checkbox) return;
        if (checkbox.checked) selected.add(checkbox.dataset.avatar);
        else selected.delete(checkbox.dataset.avatar);
        renderSelection();
    });

    list.addEventListener('click', async event => {
        const button = event.target.closest('button[data-avatar]');
        if (!button) return;
        const { characters, selectCharacterById, characterId } = getContext();
        const id = characters.findIndex(card => card.avatar === button.dataset.avatar);
        if (id < 0) {
            refreshLibrary();
            announce('This character is no longer available.');
            return;
        }
        try {
            await selectCharacterById(id);
            if (characterId !== getContext()?.characterId) refreshLibrary();
        } catch (error) {
            console.error('[Character Folders] Could not open the character', error);
            announce('Could not open this character. Try again.');
        }
    });

    more.addEventListener('click', () => {
        const previousLimit = limit;
        limit += PAGE_SIZE;
        renderResults();
        list.children[previousLimit]?.querySelector('[data-avatar]')?.focus();
    });

    const eventTypes = context.eventTypes ?? context.event_types;
    const on = (name, callback) => {
        if (eventTypes?.[name]) context.eventSource.on(eventTypes[name], callback);
    };
    for (const event of ['CHARACTER_PAGE_LOADED', 'CHARACTER_EDITED', 'CHAT_CHANGED']) on(event, refreshLibrary);
    on('CHARACTER_RENAMED', (oldAvatar, newAvatar) => {
        const id = preferences.assignments.get(oldAvatar);
        if (!id || typeof newAvatar !== 'string' || !newAvatar || oldAvatar === newAvatar) return;
        preferences.assignments.delete(oldAvatar);
        preferences.assignments.set(newAvatar, id);
        if (selected.delete(oldAvatar)) selected.add(newAvatar);
        save();
        refreshLibrary();
    });
    on('CHARACTER_DELETED', ({ character } = {}) => {
        if (preferences.assignments.delete(character?.avatar)) save();
        selected.delete(character?.avatar);
        refreshLibrary();
    });

    // Both hosts update the native list after imports and tag edits, including older versions without a page event.
    const observer = new MutationObserver(refreshLibrary);
    observer.observe(nativeList, { childList: true, attributes: true, attributeFilter: ['class'] });
    const nativeTags = panel.querySelector('.rm_tag_controls');
    if (nativeTags) observer.observe(nativeTags, { childList: true, subtree: true });
    if (nativeBulkButton) observer.observe(nativeBulkButton, { attributes: true, attributeFilter: ['class', 'aria-pressed'] });

    renderView();
}

const context = getContext();
const readyEvent = (context?.eventTypes ?? context?.event_types)?.APP_READY;
if (readyEvent) context.eventSource.on(readyEvent, () => setTimeout(mount, 0));
else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
else mount();
